//! Changing the width of the mirrored screen without losing text.
//!
//! `vt100` cuts every visible row at the new width, for good. Rewrapping everything, as terminal
//! apps do, breaks programs that redraw in place: Claude Code and other inline UIs move the cursor
//! up by the rows they printed at the old width, so rewrapped rows leave half-erased ghosts. So it
//! depends on who draws again after the resize ([`Redraws`]): text nobody redraws is rewrapped,
//! rows a program redraws keep their place and are only cut, and what was cut off is remembered
//! ([`Cut`]) and comes back when the row is still there later.

use std::num::NonZeroU16;

use vt100::capture::{BasicFormattedCaptureRange as Range, BasicFormattedCaptureState, basic_formatted_rows};
use vt100::{Callbacks, Parser, Screen};

/// Rows of scrollback at 160 columns; narrower screens keep more rows, so rewrapping drops nothing.
const SCROLLBACK: usize = 5000;

pub fn scrollback(cols: u16) -> usize {
    (SCROLLBACK * 160 / cols.max(1) as usize).clamp(SCROLLBACK, SCROLLBACK * 8)
}

/// Who draws the visible rows again when the terminal changes size.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Redraws {
    /// Nobody: plain output.
    Nobody,
    /// A shell at its prompt draws the line with the cursor again.
    Prompt,
    /// An interactive program draws its rows again, counting them as they were.
    Program,
}

/// A visible row that lost something: how it looks now, and all of it.
pub struct Cut {
    seen: String,
    full: String,
    /// The text goes on in the next row, which looks like this.
    next: Option<String>,
}

const RESET: &str = "\x1b[0m";

/// Text without colours. Only for `vt100`'s "basic" captures, which contain no other escapes.
fn plain(s: &str) -> String {
    let mut out = String::with_capacity(s.len());
    let mut it = s.chars();
    while let Some(c) = it.next() {
        if c == '\x1b' {
            it.find(|&c| c == 'm');
        } else {
            out.push(c);
        }
    }
    out
}

/// A capture's lines, each with the colours it starts with, so it can be printed on its own.
fn lines(capture: &str) -> Vec<String> {
    let mut sgr = String::new();
    capture
        .split('\n')
        .map(|l| {
            let mut out = sgr.clone();
            out.push_str(l);
            let mut rest = l;
            while let Some(i) = rest.find('\x1b') {
                let end = rest[i..].find('m').map_or(rest.len(), |e| i + e + 1);
                let code = &rest[i..end];
                if matches!(code, "\x1b[m" | "\x1b[0m") {
                    sgr.clear();
                } else {
                    sgr.push_str(code);
                }
                rest = &rest[end..];
            }
            if out.contains('\x1b') {
                out.push_str(RESET);
            }
            out
        })
        .collect()
}

fn fits(line: &str, cols: u16) -> bool {
    basic_formatted_rows(line, cols).nth(1).is_none()
}

/// Columns the line takes.
fn width(line: &str) -> usize {
    if plain(line).is_empty() { 0 } else { (1..=u16::MAX).find(|&w| fits(line, w)).unwrap_or(0) as usize }
}

/// Splits after `n` characters (escapes do not count).
fn split_chars(line: &str, n: usize) -> (&str, &str) {
    let (mut seen, mut it) = (0, line.char_indices());
    while let Some((i, c)) = it.next() {
        if c == '\x1b' {
            it.find(|&(_, c)| c == 'm');
        } else if seen == n {
            return line.split_at(i);
        } else {
            seen += 1;
        }
    }
    (line, "")
}

/// Scrollback and screen as lines (rows that wrapped are one line), and how many of them end on the screen.
fn capture(screen: &Screen) -> (Vec<String>, usize) {
    let mut text = String::new();
    let _ = screen.write_contents_formatted_basic(&mut text, Range::Full(&mut BasicFormattedCaptureState::new()));
    let rows = screen.size().0.get();
    (lines(&text), (0..rows).filter(|&r| !screen.row_wrapped(r)).count())
}

/// The visible rows, one string per row. Needs a screen whose size just changed: then no row counts as wrapped.
fn rows_of(screen: &Screen) -> Vec<String> {
    let mut text = String::new();
    let _ = screen.write_contents_formatted_basic(&mut text, Range::Visible);
    lines(&text)
}

/// Puts the missing ends back on rows that still look as they did when they were cut. Both lists are
/// in screen order, and every cut row is used once. Rows without a letter or digit (rules, box
/// borders) look the same after a redraw, so they stay as they are.
struct Heal<'a> {
    cuts: &'a [Cut],
    at: usize,
}

impl<'a> Heal<'a> {
    fn find(&mut self, line: &str) -> Option<&'a Cut> {
        if self.at >= self.cuts.len() {
            return None;
        }
        let text = plain(line);
        if !text.chars().any(char::is_alphanumeric) {
            return None;
        }
        let i = self.at + self.cuts[self.at..].iter().position(|c| c.seen == text)?;
        self.at = i + 1;
        Some(&self.cuts[i])
    }
}

/// `lines` with the missing ends back; a line that went on in the next row is one line again.
fn healed(lines: Vec<String>, heal: &mut Heal) -> Vec<String> {
    let mut out: Vec<String> = Vec::with_capacity(lines.len());
    let mut next: Option<&str> = None;
    for l in lines {
        let goes_on = next.is_some_and(|n| n == plain(&l));
        let hit = heal.find(&l);
        let text = hit.map_or(l, |c| c.full.clone());
        match out.last_mut() {
            Some(last) if goes_on => last.push_str(&text),
            _ => out.push(text),
        }
        next = hit.and_then(|c| c.next.as_deref());
    }
    out
}

/// ANSI for the scrollback and screen of the normal (not the alternate) screen, rows separated by
/// CR LF. What was cut comes back once the row has scrolled off; on the screen itself the rows stay
/// as they are, because the program counts them.
pub fn history(screen: &Screen, cuts: &[Cut]) -> String {
    let (mut lines, visible) = capture(screen);
    if !cuts.is_empty() {
        let shown = lines.split_off(lines.len().saturating_sub(visible));
        lines = healed(lines, &mut Heal { cuts, at: 0 });
        lines.extend(shown);
    }
    lines.join("\r\n")
}

/// Gives the screen a new size. The parser itself stays: it may be in the middle of an escape sequence.
pub fn resize<C: Callbacks>(p: &mut Parser<C>, cuts: &mut Vec<Cut>, cols: NonZeroU16, rows: NonZeroU16, redraws: Redraws) {
    let (rows0, cols0) = p.screen().size();
    if cols == cols0 {
        p.screen_mut().set_size(rows, cols);
        return;
    }
    let mut old = Parser::new(NonZeroU16::MIN, NonZeroU16::MIN, 0);
    std::mem::swap(old.screen_mut(), p.screen_mut());
    let mut new = Parser::new(rows, cols, scrollback(cols.get()));

    // A full-screen program (vim, less) has its own screen; the output behind it is nobody's to redraw.
    let alternate = old.screen().alternate_screen();
    if alternate {
        old.process(b"\x1b[?47l");
    }
    let redraws = if alternate { Redraws::Nobody } else { redraws };

    let (cur_row, cur_col) = old.screen().cursor_position();
    let cur_row = cur_row as usize;
    let mut joined: Vec<bool> = (0..rows0.get()).map(|r| old.screen().row_wrapped(r)).collect();
    let (mut above, visible) = capture(old.screen());
    let shown = above.split_off(above.len().saturating_sub(visible));
    // One column more first: that ends every wrap without cutting anything.
    old.screen_mut().set_size(rows0, cols0.saturating_add(1));
    let mut full = rows_of(old.screen());
    old.screen_mut().set_size(rows0, cols);
    let short = rows_of(old.screen());

    // The top line may have started in the scrollback.
    let end_of_first = joined.iter().position(|j| !j).unwrap_or(0);
    let here: usize = full[..=end_of_first].iter().map(|r| plain(r).chars().count()).sum();
    let lead = shown.first().map_or(String::new(), |l| {
        let all = plain(l).chars().count();
        if all > here { format!("{}{RESET}", split_chars(l, all - here).0) } else { String::new() }
    });

    let was = std::mem::take(cuts);
    let mut heal = Heal { cuts: &was, at: 0 };
    above = healed(above, &mut heal);
    for r in 0..full.len() {
        if let Some(c) = heal.find(&full[r]) {
            joined[r] = c.next.is_some() && c.next == full.get(r + 1).map(|f| plain(f));
            full[r] = c.full.clone();
        }
    }

    let last = full.iter().rposition(|r| !plain(r).trim().is_empty()).unwrap_or(0).max(cur_row);
    // Rows from here on keep their place and are cut.
    let fixed = match redraws {
        Redraws::Nobody => usize::MAX,
        Redraws::Prompt => (0..cur_row).rev().find(|&r| !joined[r]).map_or(0, |r| r + 1),
        Redraws::Program => 0,
    };

    for l in &above {
        new.process(l.as_bytes());
        new.process(b"\r\n");
    }
    let blank = rows0.get() as usize - 1 - last;
    if blank > 0 {
        // The screen was not full (just cleared, say): it gets no fuller with old output than it was.
        let (mut takes, mut line) = (0, lead.clone());
        for r in 0..=last {
            line.push_str(&full[r]);
            if r == last || r + 1 >= fixed || !joined[r] {
                takes += if r >= fixed { 1 } else { basic_formatted_rows(&line, cols.get()).count() };
                line.clear();
            }
        }
        let used = new.screen().cursor_position().0 as usize;
        let stay = (rows.min(rows0).get() as usize).saturating_sub(blank + takes).min(used);
        new.process(format!("\x1b[{rows};1H{}\x1b[{};1H", "\n".repeat(used - stay), stay + 1).as_bytes());
    }
    new.process(lead.as_bytes());
    if fixed == 0 && !lead.is_empty() {
        new.process(b"\r\n");
    }
    // What comes after the cursor, to find the cursor's row again.
    let mut after: Option<(u16, String)> = None;
    for r in 0..=last {
        let end = if r == last || (joined[r] && r + 1 < fixed) { "" } else { "\r\n" };
        if r >= fixed {
            let shown = |r: usize| if fits(&full[r], cols.get()) { &full[r] } else { &short[r] };
            let row = shown(r);
            new.process(row.as_bytes());
            if redraws == Redraws::Program && (joined[r] || row != &full[r]) {
                let next = (joined[r] && r < last).then(|| plain(shown(r + 1)));
                cuts.push(Cut { seen: plain(row), full: full[r].clone(), next });
            }
            new.process(end.as_bytes());
        } else if r == cur_row && fixed == usize::MAX {
            let first = if cur_col == 0 { "" } else { basic_formatted_rows(&full[r], cur_col).next().unwrap_or("") };
            let rest = &full[r][first.len()..];
            new.process(first.as_bytes());
            let missing = usize::from(cur_col).saturating_sub(width(first));
            new.process(" ".repeat(missing).as_bytes());
            let col = new.screen().cursor_position().1;
            // The rest goes on in the colours `first` ended with.
            let rest = if plain(rest).trim().is_empty() { "" } else { rest };
            new.process(format!("{rest}{RESET}{end}").as_bytes());
            after = Some((if col >= cols.get() { 0 } else { col }, format!("{rest}{end}")));
        } else {
            new.process(full[r].as_bytes());
            new.process(end.as_bytes());
            if let Some((_, a)) = &mut after {
                a.push_str(&full[r]);
                a.push_str(end);
            }
        }
    }
    let end = new.screen().cursor_position().0;
    if fixed != usize::MAX {
        let row = end.saturating_sub((last - cur_row) as u16);
        new.process(format!("\x1b[{};{}H", row + 1, cur_col.min(cols.get() - 1) + 1).as_bytes());
    } else if let Some((col, text)) = after.filter(|(_, t)| !t.is_empty()) {
        let mut probe = Parser::new(NonZeroU16::new(4000).unwrap_or(rows), cols, 0);
        probe.process(format!("\x1b[1;{}H{text}", col + 1).as_bytes());
        let row = end.saturating_sub(probe.screen().cursor_position().0);
        new.process(format!("\x1b[{};{}H", row + 1, col + 1).as_bytes());
    }

    if alternate {
        old.process(b"\x1b[?47h");
        new.process(b"\x1b[?1049h");
        new.process(old.screen().contents_formatted().as_bytes());
    }
    let s = old.screen();
    let hide: &[u8] = if s.hide_cursor() { b"\x1b[?25l" } else { b"" };
    new.process(&[s.input_mode_formatted().as_bytes(), hide, s.attributes_formatted().as_bytes()].concat());
    std::mem::swap(p.screen_mut(), new.screen_mut());
}

#[cfg(test)]
mod tests {
    use super::*;

    fn nz(n: u16) -> NonZeroU16 {
        NonZeroU16::new(n).unwrap()
    }

    fn term(cols: u16, rows: u16) -> (Parser, Vec<Cut>) {
        (Parser::new(nz(rows), nz(cols), scrollback(cols)), vec![])
    }

    /// Everything there is, without colours.
    fn text(p: &Parser, cuts: &[Cut]) -> String {
        plain(&history(p.screen(), cuts)).replace('\r', "")
    }

    fn numbered(n: usize, width: usize) -> Vec<String> {
        (1..=n).map(|i| format!("L{i:02} {} END", "1234567890".repeat(width / 10))).collect()
    }

    #[test]
    fn output_survives_narrow_and_back() {
        let want = numbered(60, 110);
        for (cols, rows) in [(46, 40), (46, 12), (90, 30), (20, 50), (200, 60)] {
            let (mut p, mut cuts) = term(140, 30);
            for l in &want {
                p.process(format!("\x1b[32m{l}\x1b[0m\r\n").as_bytes());
            }
            p.process(b"$ ");
            resize(&mut p, &mut cuts, nz(cols), nz(rows), Redraws::Nobody);
            assert_eq!(p.screen().size(), (nz(rows), nz(cols)));
            assert_eq!(text(&p, &cuts).trim_end(), format!("{}\n$", want.join("\n")), "at {cols}x{rows}");
            assert_eq!(p.screen().cursor_position(), (rows - 1, 2), "at {cols}x{rows}");
            resize(&mut p, &mut cuts, nz(140), nz(30), Redraws::Nobody);
            assert_eq!(text(&p, &cuts).trim_end(), format!("{}\n$", want.join("\n")), "back from {cols}x{rows}");
            assert_eq!(p.screen().cursor_position(), (29, 2));
            p.process(b"next");
            assert!(p.screen().contents().ends_with("END\n$ next"), "{}", p.screen().contents());
        }
    }

    #[test]
    fn history_does_not_shrink_on_a_phone() {
        let want = numbered(5000, 110);
        let (mut p, mut cuts) = term(140, 30);
        for l in &want {
            p.process(format!("{l}\r\n").as_bytes());
        }
        let t = std::time::Instant::now();
        resize(&mut p, &mut cuts, nz(46), nz(40), Redraws::Nobody);
        let took = t.elapsed();
        resize(&mut p, &mut cuts, nz(140), nz(30), Redraws::Nobody);
        assert_eq!(text(&p, &cuts).trim_end(), want.join("\n"));
        println!("5000 long lines rewrapped in {took:?}");
    }

    #[test]
    fn cursor_in_the_middle_of_the_text_stays_on_its_character() {
        let (mut p, mut cuts) = term(40, 10);
        p.process("abcdefghijklmnopqrstuvwxyz\r\n\r\nbelow".as_bytes());
        p.process(b"\x1b[1;16H"); // on the p
        resize(&mut p, &mut cuts, nz(10), nz(10), Redraws::Nobody);
        assert_eq!(p.screen().cursor_position(), (1, 5));
        p.process(b"P");
        assert_eq!(p.screen().contents(), "abcdefghijklmnoPqrstuvwxyz\n\nbelow");
    }

    #[test]
    fn a_cleared_screen_stays_clear() {
        let (mut p, mut cuts) = term(80, 10);
        for l in numbered(20, 60) {
            p.process(format!("{l}\r\n").as_bytes());
        }
        p.process(b"\x1b[H\x1b[2J$ ");
        for cols in [30, 80] {
            resize(&mut p, &mut cuts, nz(cols), nz(10), Redraws::Nobody);
            assert_eq!(p.screen().contents().trim_end(), "$");
            assert_eq!(p.screen().cursor_position(), (0, 2));
        }
    }

    #[test]
    fn a_screen_stays_as_full_as_it_was() {
        let (mut p, mut cuts) = term(140, 20);
        for l in numbered(60, 110) {
            p.process(format!("{l}\r\n").as_bytes());
        }
        p.process(b"\x1b[A\x1b[A\r\x1b[J$ "); // two blank rows below the prompt
        for (cols, rows) in [(46, 20), (100, 20), (60, 40), (140, 20)] {
            resize(&mut p, &mut cuts, nz(cols), nz(rows), Redraws::Prompt);
            let (row, col) = p.screen().cursor_position();
            assert!(row + 3 >= rows && col == 2, "prompt at {row},{col} of {rows} rows");
        }
    }

    #[test]
    fn wide_characters_and_colours_survive() {
        let (mut p, mut cuts) = term(40, 6);
        let line = "\u{6f22}\u{5b57}\u{4eee}\u{540d}".repeat(4) + " done";
        p.process(format!("\x1b[1;31m{line}\x1b[0m\r\nplain").as_bytes());
        for cols in [14, 6, 40] {
            resize(&mut p, &mut cuts, nz(cols), nz(6), Redraws::Nobody);
        }
        assert_eq!(text(&p, &cuts).trim_end(), format!("{line}\nplain"));
        let red = p.screen().cell(0, 0).unwrap();
        assert!(red.bold() && red.fgcolor() == vt100::Color::Idx(1));
        assert_eq!(p.screen().cell(1, 0).unwrap().fgcolor(), vt100::Color::Default);
        // At an odd width `vt100` does not mark the wrap before a wide character: the line stays
        // broken there, but nothing is missing.
        for cols in [15, 40] {
            resize(&mut p, &mut cuts, nz(cols), nz(6), Redraws::Nobody);
        }
        assert_eq!(text(&p, &cuts).replace('\n', "").trim_end(), format!("{line}plain"));
    }

    #[test]
    fn output_behind_a_full_screen_program_survives() {
        let want = numbered(5, 110);
        let (mut p, mut cuts) = term(140, 30);
        p.process(format!("{}\r\n$ vim", want.join("\r\n")).as_bytes());
        p.process(b"\x1b[?1049h\x1b[H\x1b[2J~ file");
        resize(&mut p, &mut cuts, nz(46), nz(20), Redraws::Program);
        assert!(p.screen().alternate_screen());
        assert_eq!(p.screen().contents().trim_end(), "~ file");
        p.process(b"\x1b[?1049l");
        assert_eq!(text(&p, &cuts).trim_end(), format!("{}\n$ vim", want.join("\n")));
        p.process(b"!");
        assert!(p.screen().contents().contains("$ vim!"));
    }

    /// A program that redraws in place the way Ink does: up by the rows it printed last, erasing
    /// each, then the new frame.
    struct Inline(usize);
    impl Inline {
        fn draw(&mut self, p: &mut Parser, print: &[String], cols: usize, note: &str) {
            let mut out = "\x1b[2K\x1b[1A".repeat(self.0) + if self.0 > 0 { "\x1b[2K\x1b[G" } else { "" };
            for l in print {
                out += &format!("{l}\r\n");
            }
            let rule = "\u{2500}".repeat(cols);
            let hint: String =
                format!("{note} and a long hint about the keys you can press right now to do things").chars().take(cols).collect();
            for l in [&rule, "> type here", &rule, &hint] {
                out += &format!("{l}\r\n");
            }
            self.0 = 4;
            p.process(out.as_bytes());
        }
    }

    #[test]
    fn a_program_that_redraws_leaves_no_ghosts_and_loses_nothing() {
        let said = numbered(20, 110);
        let (mut p, mut cuts) = term(140, 24);
        let mut ui = Inline(0);
        ui.draw(&mut p, &said[..12], 140, "ready");
        for (i, (cols, rows)) in [(46u16, 30u16), (100, 30), (46, 20), (140, 24)].into_iter().enumerate() {
            resize(&mut p, &mut cuts, nz(cols), nz(rows), Redraws::Program);
            ui.draw(&mut p, &[], cols as usize, "ready");
            ui.draw(&mut p, &said[12 + i..13 + i], cols as usize, "ready");
            let all = text(&p, &cuts);
            assert_eq!(all.matches("> type here").count(), 1, "one input field at {cols}:\n{all}");
            assert_eq!(all.matches("ready").count(), 1, "one hint at {cols}:\n{all}");
            assert_eq!(all.lines().filter(|l| l.starts_with('\u{2500}')).count(), 2, "two rules at {cols}:\n{all}");
        }
        for i in 16..20 {
            ui.draw(&mut p, &said[i..i + 1], 140, "ready");
        }
        // Printed to the end: every line is there, whole, once.
        p.process("\r\n".repeat(30).as_bytes());
        let all = text(&p, &cuts);
        for l in &said {
            assert_eq!(all.matches(l.as_str()).count(), 1, "{l}:\n{all}");
        }
    }

    #[test]
    fn a_shell_redraws_only_its_prompt_line() {
        let want = numbered(4, 60);
        let (mut p, mut cuts) = term(80, 10);
        p.process(format!("{}\r\n~/projects/site $ npm run build -- --mode production", want.join("\r\n")).as_bytes());
        resize(&mut p, &mut cuts, nz(30), nz(20), Redraws::Prompt);
        // As zsh and readline do: to the start of the line, clear to the end, print it again.
        p.process(b"\r\x1b[J~/projects/site $ npm run build -- --mode production");
        let all = text(&p, &cuts);
        assert_eq!(all.matches("npm run build").count(), 1, "{all}");
        assert!(all.starts_with(&want.join("\n")), "{all}");
    }

    #[test]
    fn modes_survive() {
        let (mut p, mut cuts) = term(80, 10);
        p.process(b"\x1b[?2004h\x1b[?1h\x1b[?25l\x1b[?1002h\x1b[?1006hhi \x1b[3");
        resize(&mut p, &mut cuts, nz(30), nz(10), Redraws::Program);
        let s = p.screen();
        assert!(s.bracketed_paste() && s.application_cursor() && s.hide_cursor());
        assert_eq!(s.mouse_protocol_mode(), vt100::MouseProtocolMode::ButtonMotion);
        // The size changed between two halves of an escape sequence.
        p.process(b"1mred");
        assert_eq!(p.screen().contents().trim_end(), "hi red");
    }

    #[test]
    fn a_narrow_pane_does_not_cut_the_text_for_good() {
        let at = |rows, cols| Parser::new(nz(rows), nz(cols), SCROLLBACK);
        let text = |p: &Parser| p.screen().contents().trim_end().to_string();
        let rewrapped = |from: &Parser, rows, cols| {
            let mut p = at(from.screen().size().0.get(), from.screen().size().1.get());
            *p.screen_mut() = from.screen().clone();
            resize(&mut p, &mut vec![], nz(cols), nz(rows), Redraws::Nobody);
            p
        };
        let long = "cargo test -p neuralagentd --lib status_watch::tests::a_long_name";
        let mut p = at(10, 80);
        p.process(format!("\x1b[32m$\x1b[0m {long}\r\nok\r\n$ ").as_bytes());
        let narrow = rewrapped(&p, 10, 30);
        assert_eq!(narrow.screen().size().1.get(), 30);
        assert_eq!(
            narrow.screen().rows(0, 30).take(4).collect::<Vec<_>>().concat().replace(' ', ""),
            format!("${long}ok").replace(' ', "")
        );
        assert_eq!(narrow.screen().cursor_position().1, 2);
        let wide = rewrapped(&narrow, 10, 80);
        assert_eq!(text(&wide), text(&p));
        assert_eq!(wide.screen().cursor_position(), p.screen().cursor_position());

        // A half typed command that wraps, the cursor at its end and inside it, both ways.
        let typed = "x".repeat(60);
        for back in [0u16, 25] {
            let mut p = at(10, 40);
            p.process(format!("one\r\n$ {typed}").as_bytes());
            let end = 62 - back;
            p.process(format!("\x1b[{};{}H", 2 + end / 40, end % 40 + 1).as_bytes());
            let wide = rewrapped(&p, 10, 80);
            assert_eq!(wide.screen().cursor_position(), (1, end), "wide, {back} back");
            let narrow = rewrapped(&p, 10, 25);
            assert_eq!(narrow.screen().cursor_position(), (1 + end / 25, end % 25), "narrow, {back} back");
        }

        // The cursor above other lines (a progress display).
        let mut p = at(10, 40);
        p.process(format!("a\r\nb\r\n{typed}\r\nc\x1b[2;2H\x1b[?25l").as_bytes());
        let wide = rewrapped(&p, 10, 80);
        assert_eq!((wide.screen().cursor_position(), wide.screen().hide_cursor()), ((1, 1), true));

        // Cleared with history above: the history stays above.
        let mut p = at(5, 40);
        for i in 0..12 {
            p.process(format!("line {i}\r\n").as_bytes());
        }
        p.process(b"\x1b[H\x1b[2Jfresh\r\n$ ");
        let narrow = rewrapped(&p, 5, 20);
        assert_eq!(text(&narrow), "fresh\n$");
        assert_eq!(narrow.screen().cursor_position(), (1, 2));

        // A full screen that scrolls: the last lines stay in view.
        let mut p = at(5, 40);
        for i in 0..12 {
            p.process(format!("line {i}\r\n").as_bytes());
        }
        p.process(b"$ ls");
        let narrow = rewrapped(&p, 5, 20);
        assert_eq!(text(&narrow), text(&p));
        assert_eq!(narrow.screen().cursor_position(), p.screen().cursor_position());
    }
}
