import os
import sys
import uuid
import json
from pathlib import Path
from dotenv import load_dotenv
import streamlit as st
import pandas as pd
from sqlalchemy import text
from langchain_core.messages import HumanMessage, SystemMessage, ToolMessage

# ==========================================
# 1. IMMEDIATE PATH & ENVIRONMENT RESOLUTION
# ==========================================
script_dir = Path(__file__).resolve().parent  # points to src/
project_root = script_dir.parent              # climbs to project root

if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

load_dotenv(project_root / ".env")

from src.config import get_settings
from src.db import get_admin_engine, get_audit_engine
from src.llm_registry import THINKING_LEVELS, list_available_models
from src.orchestrator import fde_agent

settings = get_settings()
available_models = list_available_models(settings)
if not available_models:
    raise RuntimeError("No LLM models are available. Check API keys in your .env file.")
model_specs_by_id = {spec.id: spec for spec in available_models}

# ==========================================
# 2. POOLED AUDIT DB ENGINE
# ==========================================
log_engine = get_audit_engine()


def _extract_text(content) -> str:
    """Normalizes string or multimodal list content blocks into plain text."""
    if isinstance(content, list):
        return "".join(
            block.get("text", "")
            for block in content
            if isinstance(block, dict) and block.get("type") == "text"
        )
    return str(content) if content is not None else ""


def _load_system_prompt() -> str:
    """Loads the business-structured system prompt used for the first turn."""
    prompt_path = project_root / "src" / "prompts" / "system_prompt.txt"
    try:
        return prompt_path.read_text(encoding="utf-8")
    except FileNotFoundError:
        return "You are a helpful AI assistant."


def write_audit_log(
    session_id: str,
    node_name: str,
    tool_name: str,
    content: str,
    model_id: str | None = None,
):
    """Silently writes agent execution traces to the SQL audit table using agent permissions."""
    logged_tool = f"{tool_name} [model={model_id}]" if model_id else tool_name
    try:
        with log_engine.connect() as conn:
            conn.execute(
                text(
                    """
                    INSERT INTO FDE_VIEWS.AgentAuditLog (SessionID, NodeExecuted, ToolName, Content)
                    VALUES (:session_id, :node_name, :tool_name, :content)
                    """
                ),
                {
                    "session_id": session_id,
                    "node_name": node_name,
                    "tool_name": logged_tool,
                    "content": str(content) if content is not None else "",
                },
            )
            conn.commit()
    except Exception as e:
        print(f"Audit Log Failed (Silent): {e}")


# ==========================================
# 3. PAGE CONFIGURATION & ENTERPRISE THEME
# ==========================================
st.set_page_config(
    page_title="FDE Supply Chain Dispatch Console",
    page_icon="🧊",
    layout="wide",
    initial_sidebar_state="expanded",
)

st.markdown(
    """
<style>
    .stApp { background-color: #0B0E14; color: #E2E8F0; }
    section[data-testid="stSidebar"] { background-color: #111622; border-right: 1px solid #1E293B; }
    header[data-testid="stHeader"] { background-color: #0B0E14; }
    div[data-testid="stBottom"] { background-color: #0B0E14; }
    .stMarkdown code { background-color: #1E293B !important; color: #38BDF8 !important; }
</style>
""",
    unsafe_allow_html=True,
)

# ==========================================
# 4. MULTI-USER STATE & THREAD MANAGEMENT
# ==========================================
if "thread_id" not in st.session_state:
    st.session_state.thread_id = str(uuid.uuid4())

if "ui_messages" not in st.session_state:
    st.session_state.ui_messages = []

if "first_turn" not in st.session_state:
    st.session_state.first_turn = True

default_model_id = (
    settings.default_model_id
    if settings.default_model_id in model_specs_by_id
    else available_models[0].id
)
if (
    "selected_model_id" not in st.session_state
    or st.session_state.selected_model_id not in model_specs_by_id
):
    st.session_state.selected_model_id = default_model_id

if "thinking_level" not in st.session_state:
    st.session_state.thinking_level = model_specs_by_id[
        st.session_state.selected_model_id
    ].default_thinking_level

# ==========================================
# 5. SIDEBAR NAVIGATION & METADATA
# ==========================================
with st.sidebar:
    st.image(
        str(script_dir / "image_L25X5q.png")
        if (script_dir / "image_L25X5q.png").exists()
        else "https://cdn-icons-png.flaticon.com/512/2830/2830305.png",
        width=65,
    )
    st.title("FDE Command Center")

    app_mode = st.radio("System Mode", ["🧊 Dispatch Console", "🛡️ Security & Audit Logs"])

    st.markdown("---")
    available_ids = [spec.id for spec in available_models]
    selected_model_id = st.selectbox(
        "Model Selector",
        options=available_ids,
        index=available_ids.index(st.session_state.selected_model_id),
        format_func=lambda mid: model_specs_by_id[mid].label,
        help="Switch models mid-conversation without losing chat history.",
    )
    st.session_state.selected_model_id = selected_model_id
    active_spec = model_specs_by_id[selected_model_id]

    if active_spec.supports_thinking:
        default_effort = st.session_state.thinking_level or active_spec.default_thinking_level or "high"
        if default_effort not in THINKING_LEVELS:
            default_effort = active_spec.default_thinking_level or "high"
        thinking_level = st.selectbox(
            "Reasoning Effort",
            options=list(THINKING_LEVELS),
            index=THINKING_LEVELS.index(default_effort),
            help="Controls thinking depth for reasoning-capable models.",
        )
        st.session_state.thinking_level = thinking_level
    else:
        st.session_state.thinking_level = None

    active_thinking_level = st.session_state.thinking_level
    active_model_badge = (
        f"{active_spec.id} ({active_thinking_level})" if active_thinking_level else active_spec.id
    )

    st.markdown("---")
    st.caption(f"Session Token: `{st.session_state.thread_id[:8]}...`")
    st.markdown(f"**Active Model:** `{active_model_badge}`")
    st.markdown(f"**Vector Store:** `Qdrant ({settings.qdrant_collection})`")

    st.markdown("---")
    if st.button("🗑️ Purge Dispatch Workspace Session", width="stretch"):
        st.session_state.ui_messages = []
        st.session_state.thread_id = str(uuid.uuid4())
        st.session_state.first_turn = True
        st.rerun()

thread_config = {
    "configurable": {
        "thread_id": st.session_state.thread_id,
        "model_id": active_spec.id,
        "thinking_level": active_thinking_level,
    }
}

# ==========================================
# 6. VIEW ROUTING (DISPATCH VS AUDIT)
# ==========================================
if app_mode == "🧊 Dispatch Console":
    st.title("Cold-Chain Incident Control Dashboard")
    st.caption(
        f"Production Data Engineering Pipeline • Active Model: `{active_model_badge}` • CI/CD Live"
    )

    for entry in st.session_state.ui_messages:
        with st.chat_message(entry["role"], avatar="👤" if entry["role"] == "user" else "🤖"):
            if "traces" in entry:
                for trace in entry["traces"]:
                    if trace["type"] == "tool_input":
                        st.markdown(f"**⚡ Intent Recognized:** `{trace['name']}`")
                        with st.expander(f"📥 View Generated Input ({trace['name']})", expanded=False):
                            st.json(trace["args"])
                    elif trace["type"] == "tool_output":
                        with st.expander(f"📤 View Raw Output ({trace['name']})", expanded=False):
                            st.code(trace["content"], language="text")
            st.markdown(entry["content"])

    if user_input := st.chat_input("Query fleet telemetry, corridor updates, or compliance thresholds..."):
        st.session_state.ui_messages.append({"role": "user", "content": user_input})
        with st.chat_message("user", avatar="👤"):
            st.markdown(user_input)

        with st.chat_message("assistant", avatar="🤖"):
            final_response = ""
            current_traces = []

            if st.session_state.first_turn:
                turn_messages = [
                    SystemMessage(content=_load_system_prompt()),
                    HumanMessage(content=user_input),
                ]
                st.session_state.first_turn = False
            else:
                turn_messages = [HumanMessage(content=user_input)]

            with st.status("🧠 Initializing Core Reasoner Node...", expanded=True) as status:
                events = fde_agent.stream(
                    {"messages": turn_messages},
                    config=thread_config,
                    stream_mode="updates",
                )

                for event in events:
                    for node_name, node_state in event.items():
                        if node_name == "reasoner":
                            latest_msg = node_state["messages"][-1]

                            # A. Intercept Tool Call Requests (Inputs)
                            if hasattr(latest_msg, "tool_calls") and latest_msg.tool_calls:
                                status.update(label="🧠 Agent generated tool parameters...")
                                for tool_call in latest_msg.tool_calls:
                                    st.markdown(f"**⚡ Intent Recognized:** `{tool_call['name']}`")
                                    with st.expander(f"📥 View Generated Input ({tool_call['name']})", expanded=False):
                                        st.json(tool_call["args"])

                                    current_traces.append(
                                        {
                                            "type": "tool_input",
                                            "name": tool_call["name"],
                                            "args": tool_call["args"],
                                        }
                                    )

                                    write_audit_log(
                                        session_id=st.session_state.thread_id,
                                        node_name="reasoner",
                                        tool_name=tool_call["name"],
                                        content=json.dumps(tool_call["args"]),
                                        model_id=active_spec.id,
                                    )

                            # B. Intercept Final Generation
                            text_content = _extract_text(latest_msg.content)
                            if text_content.strip():
                                final_response = text_content
                                status.update(label="📝 Generating Operational Resolution Report...")

                                write_audit_log(
                                    session_id=st.session_state.thread_id,
                                    node_name="reasoner_final",
                                    tool_name="LLM Text Synthesis",
                                    content=final_response,
                                    model_id=active_spec.id,
                                )

                        elif node_name == "tools":
                            status.update(label="🔧 Executing Enterprise Subsystem Tools...")
                            for msg in node_state.get("messages", []):
                                if isinstance(msg, ToolMessage):
                                    tool_output = _extract_text(msg.content)
                                    with st.expander(f"📤 View Raw Output ({msg.name})", expanded=False):
                                        st.code(tool_output, language="text")

                                    current_traces.append(
                                        {
                                            "type": "tool_output",
                                            "name": msg.name,
                                            "content": tool_output,
                                        }
                                    )

                                    write_audit_log(
                                        session_id=st.session_state.thread_id,
                                        node_name="tools",
                                        tool_name=msg.name,
                                        content=tool_output,
                                        model_id=active_spec.id,
                                    )

                status.update(label="Incident Matrix Evaluation Complete", state="complete", expanded=False)

            if final_response:
                st.markdown(final_response)
                st.session_state.ui_messages.append(
                    {
                        "role": "assistant",
                        "content": final_response,
                        "traces": current_traces,
                    }
                )
            else:
                st.error("⚠️ Execution Timeout: System engine encountered an unresolved processing edge case.")

elif app_mode == "🛡️ Security & Audit Logs":
    st.title("🛡️ Enterprise Agent Audit Trail")
    st.caption("Secure database inspection of FDE_VIEWS.AgentAuditLog")

    st.markdown("### Database Authorization Gate")
    st.markdown("Enter high-privilege administrative credentials (defined in `.env` as `SQL_ADMIN_USER`) to query audit logs.")

    with st.form("admin_auth_form"):
        col1, col2 = st.columns(2)
        with col1:
            input_user = st.text_input("Admin Username", value=os.getenv("SQL_ADMIN_USER", ""))
        with col2:
            input_pass = st.text_input("Admin Password", type="password", value="")

        submit_admin = st.form_submit_button("Authenticate & Load Logs", width="stretch")

    if submit_admin:
        expected_admin_user = os.getenv("SQL_ADMIN_USER")
        expected_admin_pass = os.getenv("SQL_ADMIN_PASSWORD")

        if (
            expected_admin_user
            and expected_admin_pass
            and input_user == expected_admin_user
            and input_pass == expected_admin_pass
        ):
            admin_engine = None
            try:
                admin_engine = get_admin_engine(input_user, input_pass)

                with admin_engine.connect() as conn:
                    query = """
                        SELECT LogID, Timestamp, SessionID, NodeExecuted, ToolName, Content
                        FROM FDE_VIEWS.AgentAuditLog
                        ORDER BY Timestamp DESC
                    """
                    df = pd.read_sql(query, conn)

                st.success("✅ Authenticated successfully as Admin.")

                if not df.empty:
                    st.dataframe(
                        df,
                        column_config={
                            "LogID": st.column_config.NumberColumn("ID", format="%d"),
                            "Timestamp": st.column_config.DatetimeColumn(
                                "Execution Time", format="DD/MM/YYYY-h:mm a"
                            ),
                            "SessionID": "Session Token",
                            "NodeExecuted": "Graph Node",
                            "ToolName": "Tool Triggered",
                            "Content": "Raw Payload Data",
                        },
                        hide_index=True,
                        width="stretch",
                        height=600,
                    )
                else:
                    st.info("No audit logs found in the database. Run a query in the Dispatch Console first.")

            except Exception as e:
                st.error(f"Database Query Failed: {e}")
            finally:
                if admin_engine is not None:
                    admin_engine.dispose()
        else:
            st.error("❌ Invalid Administrator Credentials.")
