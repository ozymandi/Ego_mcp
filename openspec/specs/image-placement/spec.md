# image-placement Specification

## Purpose

Lets agents put images from the web, from local workspaces and from Google Flow projects straight into Figma frames, several per frame as separate layers, so generated images land in a layout without manual importing.

## Requirements

### Requirement: Place images into a frame as layers
`place_images` SHALL put one or more images into a target frame (or the current page), each as its own layer: a rectangle with an image fill, named after the source file name, in the given order from bottom to top. It SHALL return the created node ids with their image sizes.

#### Scenario: Three images stacked in one frame
- **WHEN** `place_images` is called with frame "Hero" and three image sources, layout "stack"
- **THEN** "Hero" contains three image layers at the same position, the first at the bottom, each named after its source

#### Scenario: Images filling the frame
- **WHEN** it is called with layout "fill" and scale mode "FILL"
- **THEN** every image layer has the frame's size and its image covers it

#### Scenario: Grid of images
- **WHEN** it is called with layout "grid", columns 3 and gap 16
- **THEN** the image layers are placed in rows of three with 16 px gaps, each at its natural aspect ratio within the column width

### Requirement: Image sources
Each image source SHALL be one of: an http(s) URL, which the MCP server downloads; a workspace path; or a workspace folder with a file pattern. Only PNG, JPG, GIF and WEBP are accepted, each source is limited in size (default 20 MB), and a source that fails SHALL be reported with its reason while the others are still placed.

#### Scenario: Image from a URL
- **WHEN** a source is a public https URL to a PNG
- **THEN** the server downloads it, the plugin creates the image from the bytes, and no plugin network permission for that domain is needed

#### Scenario: Not an image
- **WHEN** a URL returns HTML (for example a sign-in page)
- **THEN** that source is reported as "not an image" and nothing is placed for it

#### Scenario: Folder pattern
- **WHEN** a source is workspace "flow", folder "android-ballerina/frames", pattern "*.png"
- **THEN** every matching PNG in that folder is placed, sorted by name

### Requirement: Image as fill of an existing node
`set_image_fill` SHALL set one image source as the fill of an existing node with a scale mode (FILL, FIT, CROP, TILE), replacing or adding to its fills.

#### Scenario: Replace a placeholder
- **WHEN** `set_image_fill` is called on rectangle "Photo placeholder" with a workspace image and scale mode FILL
- **THEN** the rectangle shows the image, cropped to cover it

### Requirement: Google Flow projects
When the Google Flow projects folder exists on the machine (as used by the google-flow skill), `setup` SHALL offer to register it as the workspace `flow`, and `list_flow_images` SHALL list a Flow project's images (in frames, bible, icons and their subfolders) with path, size and modification time, newest first.

#### Scenario: Generate and place
- **WHEN** the google-flow skill has downloaded new images into project "pau-lina" and an agent calls `list_flow_images` for "pau-lina" and then `place_images` with the newest paths
- **THEN** those images appear as layers in the target frame

#### Scenario: Flow folder missing
- **WHEN** the Flow projects folder does not exist
- **THEN** `setup` does not register the workspace and `list_flow_images` says that no `flow` workspace is registered
