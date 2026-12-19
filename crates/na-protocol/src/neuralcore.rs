//! The optional NeuralCore connection (docs/notes/neuralcore.md). A request carries one question for
//! the user's NeuralCore; the daemon asks it and returns its answer as plain JSON. Only daemons
//! that have a Core configured advertise the feature "neuralcore".

use serde::{Deserialize, Serialize};
use ts_rs::TS;

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, TS)]
#[ts(export)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub enum CoreOp {
    /// Search the notes (and optionally files / mail) by words.
    Search {
        query: String,
        /// Where to look: "brain", "files", "mail". Default: notes only.
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        sources: Option<Vec<String>>,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        limit: Option<u32>,
    },
    /// Read hits in full by their references (`brain:…`, `files:…`, `mail:…`).
    Get { refs: Vec<String> },
    /// Search the mailbox (read only).
    MailSearch {
        query: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        #[ts(optional)]
        limit: Option<u32>,
    },
    /// One mail by id.
    MailGet { id: String },
}
