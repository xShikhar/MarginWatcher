let account: string | null = null
export const setOwner = (name: string | null) => {
  account = name
}
export const storageKey = (key: string) => (account ? 'mw-user:' + account + ':' + key : key)
