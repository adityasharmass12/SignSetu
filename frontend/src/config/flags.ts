export const DEV_TOOLS =
  import.meta.env.DEV && import.meta.env.VITE_DEV_TOOLS !== 'false'

export const SHOW_DASHBOARD =
  import.meta.env.DEV || import.meta.env.VITE_SHOW_DASHBOARD === 'true'

export const ENABLE_WORDS =
  import.meta.env.VITE_ENABLE_WORDS === 'true'
