// Tool profiles: the one list used by the server filter (FIGMA_MCP_PROFILE),
// by `setup` (Hermes tools.include) and by the eval scripts
// (scripts/eval/profiles.json is generated from here by `npm run docs:tools`).
//
//   core         - canvas basics; smallest prompt (local models, LM Studio chat)
//   design       - core + components, variables, styles, prototype, images, diagrams
//   architecture - analysis/architecture boards: frames, text, sections, FigJam
//                  tables, site maps, flowcharts; no visual-design tools
//   full         - everything (no filter)
//
// Every registered tool is either in core/design or listed in FULL_ONLY, so
// a new tool cannot silently miss the profiles: scripts/check-profiles.mjs
// fails the build when one does.

export type ProfileName = "core" | "design" | "architecture" | "full";

const CORE = [
  "bridge_status",
  "list_files",
  "select_file",
  "get_current_page",
  "get_selection",
  "find_nodes",
  "get_screenshot",
  "use_figma",
  "create_frame",
  "create_rectangle",
  "create_ellipse",
  "create_text",
  "create_line",
  "clone_node",
  "move_node",
  "resize_node",
  "set_fill",
  "set_stroke",
  "set_text",
  "rename_node",
  "delete_nodes",
  "set_selection",
  "group_nodes",
  "set_auto_layout",
  "get_node_spec",
  "create_instance",
  "insert_icon",
  "list_pages",
  "set_current_page",
  "critique_design",
  // phase 12
  "save_version",
  "place_images",
  "set_effects",
  // phase 13
  "scan_texts",
  "set_texts",
] as const;

const DESIGN_EXTRA = [
  "get_metadata",
  "get_node",
  "get_components",
  "get_styles",
  "get_image",
  "get_local_variables",
  "get_file_component_sets",
  "index_design_system",
  "search_design_system",
  "list_workspaces",
  "list_dir",
  "read_text_file",
  "write_text_file",
  "import_image_to_figma",
  "create_flowchart",
  "mermaid_to_canvas",
  "create_sticky",
  "create_connector",
  "zoom_to",
  "move_to_page",
  "transfer_nodes",
  "list_fonts",
  "list_text_styles",
  "create_text_style",
  "apply_text_style",
  "list_components",
  "get_instance_properties",
  "set_instance_properties",
  "swap_instance",
  "create_component",
  "combine_as_variants",
  "detach_instance",
  "list_variable_collections",
  "list_variables",
  "create_variable_collection",
  "create_variable",
  "create_variables",
  "set_variable_value",
  "bind_variable",
  "bind_variables",
  "get_variable_defs",
  "create_from_svg",
  "search_icons",
  "list_critique_rules",
  // phase 12 (group G tools are in design too, so a design session can build boards)
  "create_section",
  "create_table",
  "fill_table",
  "get_table",
  "create_sitemap",
  "create_paint_style",
  "create_effect_style",
  "create_grid_style",
  "list_styles",
  "apply_style",
  "add_component_property",
  "edit_component_property",
  "delete_component_property",
  "bind_component_property",
  "add_variable_mode",
  "rename_variable_mode",
  "set_explicit_mode",
  "set_layout_grids",
  "set_constraints",
  "boolean_operation",
  "flatten_nodes",
  "outline_stroke",
  "list_annotation_categories",
  "set_annotations",
  "add_measurement",
  "clear_measurements",
  "export_nodes",
  "get_css",
  "set_reactions",
  "get_reactions",
  "set_flow_starting_points",
  "set_image_fill",
  "list_flow_images",
  // phase 13
  "get_instance_overrides",
  "copy_instance_overrides",
] as const;

/** Tools only in the full profile, on purpose. */
export const FULL_ONLY = [
  "help",
  "whoami",
  "get_file",
  "get_comments",
  "post_comment",
  "get_published_variables",
  "get_component_by_key",
  "get_component_set_by_key",
  "get_style_by_key",
  "get_team_components",
  "get_team_component_sets",
  "get_team_styles",
  "scan_code_connect",
  "read_code_connect",
  "find_node_mapping",
  "get_node_props_for_connect",
  "generate_code_connect",
  "save_code_connect",
  "publish_code_connect",
  "clear_design_system_cache",
  "register_workspace",
  "unregister_workspace",
  "read_binary_file",
  "make_dir",
  "move_path",
  "delete_path",
  "list_library_variables",
  "import_library_variable",
] as const;

/** Boards for analysis and site architecture (lenekob-style FigJam boards). */
const ARCHITECTURE = [
  "bridge_status", "list_files", "select_file", "get_current_page", "get_selection", "find_nodes",
  "get_screenshot", "get_node_spec", "list_pages", "set_current_page", "zoom_to",
  "create_frame", "create_rectangle", "create_ellipse", "create_text", "create_line", "set_text",
  "set_fill", "set_stroke", "move_node", "resize_node", "rename_node", "clone_node", "group_nodes",
  "delete_nodes", "set_selection", "set_auto_layout",
  "create_sticky", "create_connector", "create_flowchart", "mermaid_to_canvas",
  "create_section", "create_table", "fill_table", "get_table", "create_sitemap",
  "transfer_nodes", "move_to_page", "save_version", "export_nodes",
  "list_workspaces", "list_dir", "read_text_file",
  "scan_texts", "set_texts",
] as const;

export const PROFILES: Record<"core" | "design" | "architecture", readonly string[]> = {
  core: CORE,
  design: [...CORE, ...DESIGN_EXTRA],
  architecture: ARCHITECTURE,
};

export function isProfileName(v: string | undefined): v is ProfileName {
  return v === "core" || v === "design" || v === "architecture" || v === "full";
}

/** Tool names of a profile, or null for full (no filter). */
export function profileTools(name: ProfileName): ReadonlySet<string> | null {
  return name === "full" ? null : new Set(PROFILES[name]);
}
