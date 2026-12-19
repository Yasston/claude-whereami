// What WhereAmI keeps in the session's state ($.state): the pane's folding
// sections that are open, by title, and cache-tax's keep-warm as the pane last
// switched it, with cache-tax's reply (null until then).

export type OpenSections = string[]

export type KeepWarmState = { isOn: boolean; text: string } | null

declare module 'claude-code' {
  interface PluginState {
    whereami: { open: OpenSections; keepWarm: KeepWarmState }
  }
}
