-- Token usage for the Muse app sessions that built this entry, copied
-- from muse.db (agent.agent_message_token_usage JOIN agent.agents).
-- Agent ids: build subagent aa8aa1d9-e765-4b8f-b0c5-61acb614a180,
-- fix subagent 0787a9e6-61e6-440c-ac31-5fa3ff6af82e.
-- Rows written to bundle-inputs/muse-usage.jsonl unchanged, one JSON object per line, newest first.
SELECT u.agent_id AS agent_id, u.message_id AS message_id, u.created_at AS created_at, u.input_tokens AS input_tokens, u.output_tokens AS output_tokens, a.model AS model FROM agent.agent_message_token_usage u JOIN agent.agents a ON a.agent_id = u.agent_id WHERE u.agent_id IN ('aa8aa1d9-e765-4b8f-b0c5-61acb614a180', '0787a9e6-61e6-440c-ac31-5fa3ff6af82e') ORDER BY u.created_at DESC LIMIT 500
