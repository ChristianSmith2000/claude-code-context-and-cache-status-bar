/** What the bar shows. A percentage is null while Claude Code has no reading. */
export type Reading = {
  context: number | null
  fiveHour: number | null
  sevenDay: number | null
  /** Whole minutes the prompt cache stays warm, rounded up; 0 is cold. */
  warmMinutes: number
}

declare module 'claude-code' {
  interface PluginState {
    'prompt-bar': {
      reading: Shaped<Reading>
      isRewriting: boolean
      /** The draft the last rewrite replaced, until it is sent or brought back. */
      original: string | null
    }
  }
}
