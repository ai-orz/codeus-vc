# Codeus VC

MVP VS Code inline code completion extension with direct OpenAI-compatible model access.

## Features

- Inline ghost-text completions
- Direct OpenAI-compatible API integration
- Secure API key storage via VS Code SecretStorage
- Configurable model, base URL, debounce, and context window

## Commands

- `Codeus VC: Set API Key`
- `Codeus VC: Clear API Key`
- `Codeus VC: Toggle Inline Completions`
- `Codeus VC: Trigger Inline Completion` (`Ctrl+Alt+Space`, macOS: `Cmd+Alt+Space`, also available in editor right-click menu)
- `Codeus VC: Show Logs`

## Settings

Key settings:

- `codeusVc.enabled`
- `codeusVc.apiBaseUrl`
- `codeusVc.model`
- `codeusVc.temperature`
- `codeusVc.maxOutputTokens`
- `codeusVc.debounceMs`
- `codeusVc.prefixMaxChars`
- `codeusVc.suffixMaxChars`
- `codeusVc.contextWindowLines`
- `codeusVc.allowedLanguages`
- `codeusVc.multilineCompletions`
- `codeusVc.requestTimeoutMs`
- `codeusVc.extraRequestBody`

Example:

```json
{
  "codeusVc.maxOutputTokens": 512,
  "codeusVc.extraRequestBody": {
    "thinking": false
  }
}
```

## Development

```bash
npm install
npm run compile
```

Press `F5` in VS Code to launch the extension development host. If it is your first run, select the `Run Codeus VC Extension` debug configuration.
