# Hermes, step by step: from a clean machine to the first page in Figma

The operational companion to [agency-brutalist-hermes.md](agency-brutalist-hermes.md):
what to install, what to type, in what order, and how to tell it is working.
Windows 11, RTX 5090, Figma desktop. Commands verified against the Hermes
docs on 2026-10-11; if a flag has changed, `hermes --help` wins.

## 1. LM Studio: the model

1. Install LM Studio, download `qwen/qwen3.8-27b` (or `google/gemma-4-31b`).
2. Hermes needs **at least 64k context**, so load the model with 65536, not
   the default:

   ```powershell
   lms server start
   lms load qwen/qwen3.8-27b --context-length 65536 -y
   lms ps          # CONTEXT column must say 65536
   ```

   32k is enough for this server's eval scripts but Hermes refuses smaller
   windows; 65536 with a 27B model fits a 32 GB card with room for the KV cache.
3. Server auth: either disable "require API token" in Developer → Server
   settings, or create a token there and keep it for step 2.
4. Check: `curl http://localhost:1234/v1/models` returns the model id.

If LM Studio was restarted and `lms load` fails with `ENOENT … .internal\temp`,
create the folder `%USERPROFILE%\.lmstudio\.internal\temp` and retry.

## 2. Hermes: install and point it at LM Studio

```powershell
iex (irm https://hermes-agent.nousresearch.com/install.ps1)
hermes model                       # pick provider "LM Studio" and the loaded model
```

If the picker does not list LM Studio, set it by hand:

```powershell
hermes config set model lmstudio/qwen/qwen3.8-27b
hermes config set LM_BASE_URL http://localhost:1234/v1    # goes to .env in Hermes's home
hermes config set LM_API_KEY <token-or-anything-if-auth-is-off>
```

Hermes's home is `~/.hermes` for the CLI install and `%LOCALAPPDATA%\hermes`
for Hermes Desktop on Windows (config.yaml, skills, logs/agent.log, backups).

Smoke test with no tools: `hermes --tui`, type `hi`, get an answer, `/exit`.

## 3. This server

```powershell
npm install -g https://github.com/ozymandi/Ego_mcp/releases/latest/download/gemma-figma-mcp.tgz
gemma-figma-mcp setup --only hermes --profile design
gemma-figma-mcp doctor
```

Put `FIGMA_TOKEN` in `.env` in the state folder `setup` prints
(`%APPDATA%\ego-figma-mcp`; REST tools only, canvas works without it).
`setup` also prints `<package>`, the installed folder used below.

## 4. Figma: the plugin

1. Figma desktop → Plugins → Development → Import plugin from manifest… →
   the `manifest.json` path `setup` printed (`<package>\plugin\manifest.json`).
2. Plugins → Development → Gemma 4 MCP Bridge. The window shows a red dot
   until a daemon exists; that is fine, the daemon starts with Hermes.
3. After an update of the package, re-run the plugin.

## 5. Hermes config: server + skill

`setup` (step 3) has already written this into `config.yaml` in Hermes's
home; this is what it looks like with `--profile design`:

```yaml
mcp_servers:
  gemma_figma:                 # any name works; tools become mcp__<name>__<tool>
    command: node
    args: ["<package>/dist/server.js"]
    timeout: 120
    tools:
      include: [bridge_status, get_current_page, get_selection, find_nodes, get_screenshot,
                use_figma, create_frame, create_rectangle, create_ellipse, create_text, create_line,
                clone_node, move_node, resize_node, set_fill, set_stroke, set_text, rename_node,
                delete_nodes, set_selection, group_nodes, set_auto_layout,
                get_metadata, get_node, get_components, get_styles, get_image, get_local_variables,
                get_file_component_sets, index_design_system, search_design_system,
                list_workspaces, list_dir, read_text_file, write_text_file, import_image_to_figma,
                create_flowchart, mermaid_to_canvas, create_sticky, create_connector,
                get_node_spec, list_pages, set_current_page, zoom_to,
                list_components, create_instance, get_instance_properties, set_instance_properties,
                swap_instance, create_component, combine_as_variants, detach_instance,
                list_variable_collections, list_variables, create_variable_collection,
                create_variable, set_variable_value, bind_variable, get_variable_defs,
                create_from_svg, insert_icon, search_icons, critique_design, list_critique_rules]

skills:
  external_dirs:
    - "<package>/skills"
```

That `include` is the `design` profile as it was at the time of this run
(`src/profiles.ts` holds the current lists; `setup` writes them); for pure
canvas work use `--profile core`. Leave
`lazy` off for the first run so Hermes caches the tool schemas; you may set
`lazy: true` afterwards.

`skills.external_dirs` is not optional. Without it Hermes has no Figma skill,
and after the first session it writes its own (`figma-bridge`) from whatever
the model concluded; the live run below ran on that self-written skill for
half a day. If both exist, delete the self-written one from
`<hermes home>\skills`.

Hermes Desktop has no `/reload-mcp`; after a config change restart the app.

Verify:

```powershell
hermes mcp test figma          # must list the tools; the first line of the server log
                               # says "bridge daemon autostarted" or "running"
```

In Figma the plugin's dot turns green within two seconds of the daemon
starting.

## 6. First session: prove the chain

```powershell
hermes --tui
```

In the chat:

```
/tools               → mcp__gemma_figma__* entries are listed
Which skills do you have?   → figma-mcp appears in the list (if not: section 5)
Is Figma connected?         → one mcp__gemma_figma__bridge_status call: file name, page, plugin build
Create a 200x100 frame named "Hello" at 0,0 and screenshot it.
```

The last line should be `mcp__gemma_figma__create_frame` then
`mcp__gemma_figma__get_screenshot`, with the PNG shown in the TUI (Qwen3.8 and Gemma 4
are multimodal; Hermes attaches tool images for vision models). Delete the
frame: `Delete the frame "Hello"`.

## 7. The real session (the agency example)

1. Open a **new** session per project (`hermes --tui` again, or `/new` if
   your version has it). Old context is not useful and costs tokens.
2. Paste **message 0, the brief**, as one message. Multi-line input:
   `Alt+Enter` or `Ctrl+J` between lines, `Enter` to send. Pasting a block
   from the clipboard usually keeps the newlines; check before sending.
3. Send **message 1** (page, fonts, tokens) and wait for the final reply.
   Do not queue the next message while tools are running.
4. Look at Figma, not only at the chat: the WIP page exists, the collection
   "Brutal" shows in the variables panel.
5. Continue with messages 2 → 7 from the example, one at a time. After each
   page build, open the screenshot Hermes attached; if the page drifted
   (rounded cards, shadows, Inter headings), answer with the one-line
   correction from the example and let it redo that page only.
6. Critique step: read the kept/fixed list; disagree in plain words
   ("fix the numbered labels too").
7. `/save` at milestones. `hermes -c` resumes the last session later.

## 8. What happens under the hood (so you can tell drift from failure)

| You see | It means |
|---------|----------|
| Hermes says it loaded the skill `figma-mcp` | the SKILL.md was read; prompts can stay short |
| `mcp__gemma_figma__bridge_status` on every message | old skill text; pull the repo, restart Hermes |
| a 60-90 s pause after a tool result, nothing in Figma | context compaction; `agent.log` says `conversation_compression` |
| the model writes a skill at the end of a session | normal; read it before the next session, delete it if it contradicts `figma-mcp` |
| "Bridge daemon not reachable" | daemon died; `bridge_status` restarts it; else `start-bridge.bat`, check `daemon.log` |
| "Figma plugin not connected" | plugin window closed; re-run it, press Reconnect |
| tool result `…[truncated: N more chars]` | response capped at 20k chars; ask for a smaller `max_depth` or specific ids |
| a very long pause then prose, no tool call | the model's output limit was hit while reasoning; raise Hermes's max output tokens |
| context compression notice | Hermes compacted at 50% of the window; repeat the ids you still need in the next message |
| `exceed_context_size_error` | model loaded with a small context; reload with 65536 |

## 9. Daily start, after everything is installed

1. Open Figma, run the plugin.
2. `lms ps` — model loaded with 65536? If not, `lms load … --context-length 65536 -y`.
3. `hermes --tui`, paste the brief or `hermes -c` to continue.

The daemon, the MCP server and the skill take care of themselves.

## 10. What the live run showed

2026-10-11, Qwen3.8 27B through Hermes Desktop, the agency example start to
finish, about half a day. Figma got a structurally valid file: the `Brutal`
collection, six text styles, Button/Tag/Nav/Divider/Icon atoms with variant
sets, four organisms, seven desktop pages and a mobile home, every page at
0 primary findings. The designer's verdict: not accepted, "hard to call it a
wireframe". Every section was the literal minimum for its name; nothing in
the composition came from the brief's style words.

Where the time went, in order of cost:

1. **Turn cost.** 15-20 s per model step, one tool call per step, plus a
   75-90 s context compaction every one or two steps once the session
   passed ~55k tokens.
2. **Drift.** Rebuilding pages instead of editing, building on whatever
   page was current, 96 px display type on a 390 px mobile frame, plain
   text where instances existed. Each needed a correction message.
3. **Setup.** The session ran on Hermes's self-written `figma-bridge` skill
   because `skills.external_dirs` did not include the repo and the old
   `requires_toolsets` line would have hidden `figma-mcp` anyway.
4. **Operator mistakes.** Changing the current page or deleting nodes while
   the agent works sends it to the wrong page; read by id only.

What held: the bridge, the tools (no tool failures after `create_variables`
and `bind_variables` landed), rollback on failed snippets, the critique as a
hygiene check.

Conclusion: a local 27B model executes a precise spec and cannot invent one.
Give it [workflow 04](../04-build-from-reference.md) (a screenshot to
reproduce), [02](../02-edit-and-propose.md) and [03](../03-atomize-for-handoff.md);
give the brief-to-design step to a hosted model or do the first page by hand.
