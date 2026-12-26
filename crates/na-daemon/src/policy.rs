//! What a client may do without asking.
//!
//! The desktop window is the user at the keyboard: everything is allowed. Phones and the
//! orchestrator may start, prompt and stop agents only in approved workspaces; typing into a
//! raw shell, changing approvals and settings needs the desktop (the approval queue that turns
//! these into "confirm on desktop/phone" prompts arrives with the remote in M5).

use na_protocol::{ApiError, ClientInfo, ClientKind, ErrorCode, Request};

use crate::core::{Core, err};

pub fn check(core: &Core, client: &ClientInfo, req: &Request) -> Result<(), ApiError> {
    if client.kind == ClientKind::Desktop {
        return Ok(());
    }
    let ws_of_session = |sid: &String| core.read(|s| s.sessions.get(sid).map(|x| (x.workspace_id.clone(), x.profile_id.clone())));
    let approved = |ws: &String| core.read(|s| s.workspaces.iter().any(|w| &w.id == ws && w.approved));
    let remote = matches!(client.kind, ClientKind::Web | ClientKind::Android);
    let needs = |what: &str| Err(err(ErrorCode::NeedsApproval, format!("{what} needs confirmation on the desktop")));
    // The owner at another device can turn that on from there; Neural cannot.
    let closed = |what: &str| match remote {
        true => Err(err(ErrorCode::NeedsApproval, "This project is not approved for phones. Turn on Approved in Settings, Workspaces.")),
        false => needs(what),
    };
    match req {
        // The emergency switch works from anywhere; everything else about the account is desktop-only.
        Request::RemoteEnable { enabled: false } => Ok(()),
        Request::RemoteSignIn { .. }
        | Request::RemoteSignOut
        | Request::RemoteSignOutEverywhere
        | Request::RemoteEnable { .. }
        | Request::RemotePair
        | Request::RemoteRevoke { .. } => needs("changing remote access"),
        Request::WorkspaceAdd { ssh: Some(_), .. } if client.kind == ClientKind::Orchestrator => needs("connecting to another computer"),
        Request::SessionStart(st) if st.profile_id.starts_with(crate::profiles::INSTALL_PREFIX) => needs("installing a CLI"),
        Request::SessionStart(st) if !approved(&st.workspace_id) => closed("starting an agent outside an approved workspace"),
        Request::SessionStart(st) if st.profile_id == "shell" && client.kind == ClientKind::Orchestrator => needs("opening a raw shell"),
        Request::SessionPrompt { id, .. } | Request::SessionStop { id } | Request::SessionRestart { id } => match ws_of_session(id) {
            Some((ws, _)) if approved(&ws) => Ok(()),
            Some(_) => closed("controlling an agent outside an approved workspace"),
            None => Err(err(ErrorCode::NotFound, crate::core::NO_SESSION)),
        },
        Request::Upload { sid, .. }
        | Request::UploadCancel { sid, .. }
        | Request::CvFiles { sid, .. }
        | Request::CvFile { sid, .. }
        | Request::CvTaskOutput { sid, .. } => match ws_of_session(sid) {
            Some((ws, _)) if approved(&ws) => Ok(()),
            Some(_) => closed("adding files for an agent outside an approved workspace"),
            None => Err(err(ErrorCode::NotFound, crate::core::NO_SESSION)),
        },
        Request::CvAction { sid, .. } => match ws_of_session(sid) {
            Some((ws, _)) if approved(&ws) => Ok(()),
            Some(_) => closed("controlling an agent outside an approved workspace"),
            None => Err(err(ErrorCode::NotFound, crate::core::NO_SESSION)),
        },
        Request::TermWrite { sid, .. } => match ws_of_session(sid) {
            Some((_, profile)) if profile == "shell" && client.kind == ClientKind::Orchestrator => needs("typing into a raw shell"),
            Some((ws, _)) if approved(&ws) => Ok(()),
            Some(_) => closed("typing into an agent outside an approved workspace"),
            None => Err(err(ErrorCode::NotFound, crate::core::NO_SESSION)),
        },
        Request::GitChanges { workspace_id, .. } | Request::GitDiff { workspace_id, .. } if !approved(workspace_id) => {
            closed("looking at changes outside an approved workspace")
        }
        // Left folders: the list has only those of approved projects for others than the desktop.
        Request::WorktreeLeftMerge { .. } | Request::WorktreeLeftDiscard { .. } | Request::WorktreesLeftClear { .. }
            if client.kind == ClientKind::Orchestrator =>
        {
            Err(err(ErrorCode::Forbidden, "only the user can do this"))
        }
        Request::WorktreeWork { session_id } | Request::WorktreeMerge { session_id } | Request::WorktreeDiscard { session_id, .. } => {
            match ws_of_session(session_id) {
                Some((ws, _)) if approved(&ws) => Ok(()),
                Some(_) => closed("an agent's own folder outside an approved workspace"),
                None => Err(err(ErrorCode::NotFound, crate::core::NO_SESSION)),
            }
        }
        // Host settings and updates (D42): the account's own phones and browsers may do these
        // (the relay only lets the signed-in owner's approved devices connect); Neural may not.
        Request::SettingsSet { .. } | Request::LlmKeySet { .. } if remote => Ok(()),
        // Managing workspaces from the owner's own devices: rename, remove, approve.
        Request::WorkspaceRemove { .. } | Request::WorkspaceUpdate { .. } if remote => Ok(()),
        Request::HostModels
        | Request::HostModelDownload { .. }
        | Request::HostModelDelete { .. }
        | Request::HostUpdateCheck
        | Request::HostSystem
        | Request::HostRestart
        | Request::HostUi { .. }
            if remote =>
        {
            Ok(())
        }
        Request::HostModels
        | Request::HostModelDownload { .. }
        | Request::HostModelDelete { .. }
        | Request::HostUpdateCheck
        | Request::HostSystem
        | Request::HostRestart
        | Request::HostUi { .. }
        | Request::HostNotice { .. } => Err(err(ErrorCode::Forbidden, "only the owner's devices can change the host")),
        Request::WorkspaceUpdate { approved: Some(_), .. }
        | Request::SettingsSet { .. }
        | Request::ProfileSave { .. }
        | Request::ProfileDelete { .. } => needs("this change"),
        Request::WorkspaceRemove { .. } => needs("removing a workspace"),
        Request::McpSave { .. } | Request::McpDelete { .. } | Request::McpImport => needs("changing MCP servers"),
        Request::LlmKeySet { .. } => needs("changing model keys"),
        // Reports and what they contain are for people, not for Neural.
        Request::DiagnosticsPreview { .. } | Request::DiagnosticsSend { .. } | Request::ReportsMine
            if client.kind == ClientKind::Orchestrator =>
        {
            Err(err(ErrorCode::Forbidden, "only the user can do this"))
        }
        // The user's Core holds private notes and mail: Neural does not read it through this path.
        Request::CoreQuery { .. } if client.kind == ClientKind::Orchestrator => Err(err(ErrorCode::Forbidden, "only the user can do this")),
        // Neural does not talk to itself.
        Request::OrchSend { .. } | Request::OrchClear | Request::LlmTest if client.kind == ClientKind::Orchestrator => {
            Err(err(ErrorCode::BadRequest, "not available to the orchestrator"))
        }
        // Only a person answers Neural's confirmations or changes how it works (D63).
        Request::NeuralConfirm { .. } | Request::NeuralMode { .. } if client.kind == ClientKind::Orchestrator => {
            Err(err(ErrorCode::Forbidden, "only the user can do this"))
        }
        Request::CatalogRefresh => Ok(()),
        _ => Ok(()),
    }
}
