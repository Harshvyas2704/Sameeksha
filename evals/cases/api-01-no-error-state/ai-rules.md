# AI Review Rules

<!--
Sameeksha reads this file from the BASE branch. Changes take effect after they are merged.
Propose new rules with a PR comment:  /rule <plain text>

Format for every rule (D6):
  ## <ID>: <short title>
  - layer: SECURITY | API | UI | NAVIGATION | GENERAL
  - severity: BLOCKER | WARNING | NITPICK      (default; the model can lower it, never raise it)
  - detect: <extra keywords, comma separated> (optional)
  - status: active | retired                  (optional, default active)

  One or two sentences: what the rule is and why.
  Optional Bad / Good examples.

IDs:
  - Prefix by layer: SEC, API, UI, NAV, GEN
  - Never reuse an ID. Retire rules instead of deleting them.

Ignore a rule on one line of code:
  // sameeksha-ignore SEC-02: reason
-->

## SEC-01: No secrets in code
- layer: SECURITY
- severity: BLOCKER
- detect: api_key, apiKey, secret, password, BEGIN PRIVATE KEY

Never hard-code API keys, passwords, or private keys. Read them from env config or a secrets manager.

## SEC-02: Store tokens in secure storage
- layer: SECURITY
- severity: BLOCKER
- detect: AsyncStorage, localStorage, MMKV

Auth tokens go in Keychain (iOS) / Keystore (Android), e.g. via react-native-keychain. AsyncStorage and localStorage are plain text.

Bad:
```ts
await AsyncStorage.setItem("token", token);
```
Good:
```ts
await Keychain.setGenericPassword("token", token);
```

## API-01: Handle loading, error, and empty states
- layer: API
- severity: WARNING

Every network call that feeds the UI must handle loading, error, and empty results. A screen should never show a blank view or crash when the call fails.

## API-02: Use the shared API client
- layer: API
- severity: WARNING
- detect: fetch(, axios.

Make calls through the shared API client (e.g. `src/api/client.ts`), not raw `fetch` or `axios` in screens. The client adds auth headers, timeouts, and error mapping.

## UI-01: No inline styles in list items
- layer: UI
- severity: WARNING
- detect: FlatList, SectionList, renderItem

Inline style objects in `renderItem` are recreated on every render. Use `StyleSheet.create` outside the component.

## NAV-01: Type all route params
- layer: NAVIGATION
- severity: WARNING

Every screen's params must be declared in the navigator's `ParamList` type. No `route.params as any`.

## NAV-02: Reset the stack on logout
- layer: NAVIGATION
- severity: WARNING
- detect: logout, signOut, removeItem

After logout, call `navigation.reset` to the Login screen so the user can't press back into private screens.

## GEN-01: Await every promise
- layer: GENERAL
- severity: WARNING

Async calls must be awaited or explicitly handled with `.catch`. Unhandled promises hide errors.
