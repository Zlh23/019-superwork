use serde_json::{json, Value};
use std::io::Write;
use std::process::{Command, Stdio};
use tempfile::tempdir;

fn invoke(data_dir: &std::path::Path, request: Value) -> Value {
    let mut child = Command::new(env!("CARGO_BIN_EXE_harness_ui_api"))
        .env("HARNESS_MCP_DATA_DIR", data_dir)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .expect("启动 Harness 用户端 API");
    child
        .stdin
        .take()
        .expect("stdin")
        .write_all(request.to_string().as_bytes())
        .expect("写入请求");
    let output = child.wait_with_output().expect("读取 API 响应");
    assert!(
        output.status.success(),
        "API 进程异常退出：{}",
        String::from_utf8_lossy(&output.stderr)
    );
    serde_json::from_slice(&output.stdout).expect("有效 JSON 响应")
}

#[test]
fn user_api_creates_lists_and_reads_ticket_from_shared_store() {
    let data_dir = tempdir().expect("临时工单目录");
    let created = invoke(
        data_dir.path(),
        json!({
            "action": "create",
            "title": "工作台工单",
            "description": "通过用户端 API 创建并复读工单"
        }),
    );
    assert_eq!(created["ok"], true);
    let ticket_id = created["data"]["ticket"]["ticket_id"]
        .as_str()
        .expect("ticket id");
    assert_eq!(created["data"]["ticket"]["title"], "工作台工单");

    let listed = invoke(data_dir.path(), json!({ "action": "list" }));
    assert_eq!(listed["ok"], true);
    assert_eq!(listed["data"]["tickets"].as_array().unwrap().len(), 1);
    assert_eq!(listed["data"]["tickets"][0]["ticket_id"], ticket_id);

    let read = invoke(
        data_dir.path(),
        json!({ "action": "get", "ticket_id": ticket_id }),
    );
    assert_eq!(read["ok"], true);
    assert_eq!(read["data"]["ticket"]["ticket_id"], ticket_id);
    assert_eq!(
        read["data"]["ticket"]["problem_revisions"][0]["text"],
        "通过用户端 API 创建并复读工单"
    );
}
