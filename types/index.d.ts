// What WhereAmI keeps in the session's state ($.state): the pane's folding
// sections that are open, by title.

export type OpenSections = string[]

declare module 'claude-code' {
  interface PluginState {
    whereami: { open: OpenSections }
  }
}
