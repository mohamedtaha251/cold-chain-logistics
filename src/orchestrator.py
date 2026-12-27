import sys
from pathlib import Path
from typing import Annotated, TypedDict

from langchain_core.messages import BaseMessage, SystemMessage
from langgraph.graph import StateGraph, START
from langgraph.graph.message import add_messages
from langgraph.prebuilt import ToolNode, tools_condition
from langgraph.checkpoint.memory import MemorySaver

# ==========================================
# 1. SETUP & PATH RESOLUTION
# ==========================================
script_dir = Path(__file__).resolve().parent
project_root = script_dir.parents[0]

if str(project_root) not in sys.path:
    sys.path.insert(0, str(project_root))

from src.agent_tools import query_telemetry_db, fetch_corridor_conditions, search_compliance_sop
from src.config import Settings, get_settings


class AgentState(TypedDict):
    messages: Annotated[list[BaseMessage], add_messages]


# ==========================================
# 2. FACTORY INITIALIZATION: AGENT REASONER LLM
# ==========================================
def build_llm(cfg: Settings):
    """Build a deterministic, timeout-bounded LLM client from validated Settings."""
    if cfg.agent_llm == "GEMINI":
        print("Brain Mode: Utilizing Cloud Gemini Reasoner (gemini-3.5-flash-lite)...")
        from langchain_google_genai import ChatGoogleGenerativeAI
        assert cfg.gemini_api_key is not None
        return ChatGoogleGenerativeAI(
            model="gemini-3.5-flash-lite",
            google_api_key=cfg.gemini_api_key.get_secret_value(),
            temperature=0,
            timeout=cfg.llm_timeout_seconds,
            max_retries=cfg.llm_max_retries,
        )

    if cfg.agent_llm == "OPENAI":
        print("Brain Mode: Utilizing Cloud OpenAI Reasoner (gpt-4o)...")
        from langchain_openai import ChatOpenAI
        assert cfg.openai_api_key is not None
        return ChatOpenAI(
            model="gpt-4o",
            api_key=cfg.openai_api_key.get_secret_value(),
            temperature=0,
            timeout=cfg.llm_timeout_seconds,
            max_retries=cfg.llm_max_retries,
        )

    raise ValueError(f"Unsupported AGENT_LLM provider: {cfg.agent_llm}")


settings = get_settings()
llm = build_llm(settings)

fde_tools = [query_telemetry_db, fetch_corridor_conditions, search_compliance_sop]
llm_with_tools = llm.bind_tools(fde_tools)


# ==========================================
# 3. GRAPH ARCHITECTURE ASSEMBLY
# ==========================================
def reasoning_node(state: AgentState):
    response = llm_with_tools.invoke(state["messages"])
    return {"messages": [response]}


print("Compiling LangGraph FDE Orchestrator...")
graph_builder = StateGraph(AgentState)
graph_builder.add_node("reasoner", reasoning_node)
graph_builder.add_node("tools", ToolNode(fde_tools))

graph_builder.add_edge(START, "reasoner")
graph_builder.add_conditional_edges("reasoner", tools_condition)
graph_builder.add_edge("tools", "reasoner")

fde_agent = graph_builder.compile(checkpointer=MemorySaver())


# ==========================================
# 4. CHAT LOOP TESTING PANEL
# ==========================================
if __name__ == "__main__":
    print("\n" + "=" * 55)
    print("FDE Supply Chain Orchestrator State Machine Online")
    print(f"   Configured Execution: [LLM: {settings.agent_llm}] -> [Embeddings: {settings.embeddings_model}]")
    print("=" * 55 + "\n")

    # Load the business-structured system prompt from the external file
    prompt_path = project_root / "src" / "prompts" / "system_prompt.txt"
    try:
        with open(prompt_path, "r", encoding="utf-8") as f:
            system_instructions = f.read()
    except FileNotFoundError:
        print(f"Error: Could not find {prompt_path}")
        system_instructions = "You are a helpful AI assistant."

    system_prompt = SystemMessage(content=system_instructions)

    thread_config = {"configurable": {"thread_id": "production_test_1"}}
    first_turn = True

    while True:
        user_input = input("\nDispatcher > ")
        if user_input.lower() in ["exit", "quit"]:
            break

        messages = [system_prompt, ("user", user_input)] if first_turn else [("user", user_input)]
        first_turn = False

        events = fde_agent.stream(
            {"messages": messages},
            config=thread_config,
            stream_mode="updates",
        )
        for event in events:
            for node_name, node_state in event.items():
                if node_name == "tools":
                    print("   [System] Retrieving external data elements via ToolNode...")
                elif node_name == "reasoner":
                    latest_msg = node_state["messages"][-1]
                    if latest_msg.content:
                        if isinstance(latest_msg.content, list):
                            text = "".join(
                                block.get("text", "")
                                for block in latest_msg.content
                                if isinstance(block, dict) and block.get("type") == "text"
                            )
                        else:
                            text = str(latest_msg.content)
                        if text.strip():
                            print(f"\nFDE Agent:\n{text}")
