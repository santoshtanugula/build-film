//! Build Film: a project's Git history as a film of 30 seconds at most.
//!
//! The film is made in the web page (`web-src/`). This side only answers what the page asks
//! about the project: its commits, their patches, today's files.

use openidea_plugin::views::{View, ViewEvent, Viewport, Views, WebTab};
use openidea_plugin::{Error, Invocation, Plugin, Project, host, register_plugin};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

const TAB: &str = "film";
const MAX_COMMITS: u32 = 1000;
const MAX_TEXT: u64 = 512 * 1024;
const MAX_IMAGE: u64 = 3 * 1024 * 1024;

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Ask {
    /// The project and its commits, newest first.
    Project,
    /// What a range of commits changed; without one, what isn't committed yet.
    Patch { range: Option<String> },
    /// Today's text of a file; null when it is missing, binary or large.
    Text { path: String },
    /// A picture file as a data URL.
    Image { path: String },
}

#[derive(Deserialize)]
struct Request {
    id: u32,
    #[serde(flatten)]
    ask: Ask,
}

#[derive(Serialize)]
struct Commit {
    id: String,
    at: i64,
    title: String,
    parents: Vec<String>,
}

#[derive(Default)]
pub struct Main;

fn name_of(root: &str) -> &str {
    root.trim_end_matches(['/', '\\']).rsplit(['/', '\\']).next().unwrap_or(root)
}

/// `<commit>..<commit>`, both full ids: nothing else from the page reaches Git.
fn is_range(range: &str) -> bool {
    let id = |s: &str| matches!(s.len(), 40 | 64) && s.bytes().all(|b| b.is_ascii_hexdigit());
    range.split_once("..").is_some_and(|(from, to)| id(from) && id(to))
}

fn image_type(path: &str) -> Option<&'static str> {
    match path.rsplit('.').next()?.to_ascii_lowercase().as_str() {
        "png" => Some("image/png"),
        "jpg" | "jpeg" => Some("image/jpeg"),
        "gif" => Some("image/gif"),
        "webp" => Some("image/webp"),
        "svg" => Some("image/svg+xml"),
        _ => None,
    }
}

fn base64(bytes: &[u8]) -> String {
    const DIGITS: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let n = (0..3).fold(0u32, |n, i| n << 8 | u32::from(chunk.get(i).copied().unwrap_or(0)));
        for i in 0..4 {
            out.push(if i <= chunk.len() { DIGITS[(n >> (18 - 6 * i)) as usize & 63] as char } else { '=' });
        }
    }
    out
}

fn small(project: &Project, path: &str, max: u64) -> bool {
    project.stat(path).is_ok_and(|stat| stat.size <= max)
}

fn answer(project: &Project, ask: Ask) -> Result<Value, Error> {
    match ask {
        Ask::Project => {
            let root = project.root()?;
            let status = project.vcs_status()?;
            let commits: Vec<Commit> = project
                .vcs_log(None, MAX_COMMITS)?
                .into_iter()
                .map(|c| Commit { id: c.id, at: c.date * 1000, title: c.subject, parents: c.parents })
                .collect();
            Ok(json!({
                "name": name_of(&root),
                "root": root.replace('\\', "/"),
                "repository": status.as_ref().map(|s| s.root.replace('\\', "/")),
                "changed": status.map_or(0, |s| s.changed_files),
                "commits": commits,
                "locale": host::locale(),
            }))
        }
        Ask::Patch { range } => {
            if range.as_deref().is_some_and(|range| !is_range(range)) {
                return Err("not a range of commits".into());
            }
            Ok(project.vcs_diff(None, range.as_deref())?.into())
        }
        Ask::Text { path } => Ok(match small(project, &path, MAX_TEXT) {
            true => project.read_file(&path).ok().into(),
            false => Value::Null,
        }),
        Ask::Image { path } => Ok(match image_type(&path) {
            Some(mime) if small(project, &path, MAX_IMAGE) => project
                .read_bytes(&path)
                .ok()
                .map(|bytes| format!("data:{mime};base64,{}", base64(&bytes)))
                .into(),
            _ => Value::Null,
        }),
    }
}

impl Plugin for Main {
    fn run_command(&mut self, id: &str, ctx: &Invocation, _arg: Option<&str>) -> Result<Option<String>, Error> {
        if id != "watch" {
            return Err(format!("unknown command {id}").into());
        }
        let root = ctx.project().ok_or("Open a project first")?.root()?;
        host::open_web_tab(&WebTab::new(TAB, &root, format!("Film of {}", name_of(&root))))?;
        Ok(None)
    }
}

impl Views for Main {
    fn render(&mut self, view: &str, _viewport: Option<Viewport>, _ctx: &Invocation) -> Result<View, Error> {
        Err(format!("unknown view {view}").into())
    }

    fn handle(&mut self, view: &str, event: ViewEvent, ctx: &Invocation) -> Result<(), Error> {
        let Some(message) = event.tab_message() else { return Ok(()) };
        let request: Request = serde_json::from_str(&message.text).map_err(|e| Error::from(e.to_string()))?;
        let result = ctx.project().ok_or_else(|| "Open a project first".into()).and_then(|p| answer(&p, request.ask));
        let reply = match result {
            Ok(value) => json!({ "id": request.id, "value": value }),
            Err(error) => json!({ "id": request.id, "error": error.to_string() }),
        };
        host::post_tab_message(view, &message.key, &reply.to_string())
    }
}

register_plugin!(Main, views);

#[cfg(test)]
mod tests {
    use super::*;
    use openidea_plugin::mock::MockHost;

    fn ask(host: &MockHost, request: Value) -> Value {
        let data = json!({ "key": "/project", "text": request.to_string() }).to_string();
        let event = ViewEvent::Other { kind: "tab-message".into(), data };
        Main.handle(TAB, event, &host.invocation()).unwrap();
        serde_json::from_str(&host.tab_messages().last().unwrap().2).unwrap()
    }

    #[test]
    fn opens_the_film_of_the_project() {
        let host = MockHost::install();
        Main.run_command("watch", &host.invocation(), None).unwrap();
        assert_eq!(host.web_tabs().values().next().unwrap().title, "Film of project");
    }

    #[test]
    fn only_a_range_of_commits_reaches_git() {
        let host = MockHost::install();
        host.set_vcs_reads(Vec::new(), "/project/a", Vec::new(), Some("diff".into()));
        let id = "a".repeat(40);
        for bad in ["HEAD", "--output=/tmp/x", "a..b", &format!("{id}..{id} -O/tmp"), &format!("{id}...{id}")] {
            let reply = ask(&host, json!({ "id": 1, "op": "patch", "range": bad }));
            assert_eq!(reply["error"], "not a range of commits", "{bad}");
        }
        assert_eq!(ask(&host, json!({ "id": 2, "op": "patch", "range": format!("{id}..{id}") }))["value"], "diff");
        assert_eq!(ask(&host, json!({ "id": 3, "op": "patch" }))["value"], "diff");
    }

    #[test]
    fn reads_texts_and_pictures_of_the_project() {
        let host = MockHost::install();
        host.add_file("/project/index.html", "<p>Hi");
        // The mock knows the size of text files only.
        host.add_file("/project/logo.png", "");
        host.add_file_bytes("/project/logo.png", b"abcd");
        assert_eq!(ask(&host, json!({ "id": 1, "op": "text", "path": "/project/index.html" }))["value"], "<p>Hi");
        assert_eq!(ask(&host, json!({ "id": 2, "op": "text", "path": "/project/gone.html" }))["value"], Value::Null);
        assert_eq!(ask(&host, json!({ "id": 3, "op": "image", "path": "/project/logo.png" }))["value"], "data:image/png;base64,YWJjZA==");
        assert_eq!(ask(&host, json!({ "id": 4, "op": "image", "path": "/project/index.html" }))["value"], Value::Null);
    }
}
