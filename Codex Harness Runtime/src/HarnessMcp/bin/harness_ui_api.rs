use std::io::{self, Read};

use codex_harness_runtime::{ActorContext, TicketService};
use serde::Deserialize;
use serde_json::{json, Value};

#[derive(Debug, Deserialize)]
#[serde(deny_unknown_fields)]
struct Request {
    action: String,
    #[serde(default)]
    ticket_id: Option<String>,
    #[serde(default)]
    title: Option<String>,
    #[serde(default)]
    description: Option<String>,
    #[serde(default)]
    question_id: Option<String>,
    #[serde(default)]
    answer: Option<String>,
}

fn run(request: Request) -> Result<Value, String> {
    let data_dir = std::env::var("HARNESS_MCP_DATA_DIR")
        .map_err(|_| "HARNESS_MCP_DATA_DIR 未配置".to_string())?;
    let service = TicketService::open(data_dir).map_err(|error| error.to_string())?;
    let user = ActorContext::user();

    match request.action.as_str() {
        "list" => service
            .list_tickets()
            .map(|tickets| json!({ "tickets": tickets }))
            .map_err(|error| error.to_string()),
        "get" => {
            let ticket_id = required(request.ticket_id, "ticket_id")?;
            service
                .get_ticket_view(&ticket_id)
                .map(|ticket| json!({ "ticket": ticket }))
                .map_err(|error| error.to_string())
        }
        "create" => {
            let title = required(request.title, "title")?;
            let description = required(request.description, "description")?;
            service
                .create_ticket(&title, &description)
                .map(|ticket| json!({ "ticket": ticket }))
                .map_err(|error| error.to_string())
        }
        "answer" => {
            let ticket_id = required(request.ticket_id, "ticket_id")?;
            let question_id = required(request.question_id, "question_id")?;
            let answer = required(request.answer, "answer")?;
            service
                .answer_user_question(&user, &ticket_id, &question_id, &answer)
                .map(|question| json!({ "question": question }))
                .map_err(|error| error.to_string())
        }
        "resolve" => {
            let ticket_id = required(request.ticket_id, "ticket_id")?;
            service
                .resolve_ticket(&user, &ticket_id)
                .map(|ticket| json!({ "ticket": ticket }))
                .map_err(|error| error.to_string())
        }
        "withdraw" => {
            let ticket_id = required(request.ticket_id, "ticket_id")?;
            service
                .soft_withdraw(&user, &ticket_id)
                .map(|ticket| json!({ "ticket": ticket }))
                .map_err(|error| error.to_string())
        }
        _ => Err("不支持的工单操作".into()),
    }
}

fn required(value: Option<String>, name: &str) -> Result<String, String> {
    let value = value.unwrap_or_default();
    let value = value.trim();
    if value.is_empty() {
        return Err(format!("缺少 {name}"));
    }
    Ok(value.to_string())
}

fn main() {
    let mut input = String::new();
    let result = io::stdin()
        .read_to_string(&mut input)
        .map_err(|error| error.to_string())
        .and_then(|_| serde_json::from_str::<Request>(&input).map_err(|error| error.to_string()))
        .and_then(run);
    match result {
        Ok(value) => println!("{}", json!({ "ok": true, "data": value })),
        Err(error) => println!("{}", json!({ "ok": false, "error": error })),
    }
}
