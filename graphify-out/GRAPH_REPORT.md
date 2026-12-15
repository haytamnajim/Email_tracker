# Graph Report - Email-Tacker  (2026-12-15)

## Corpus Check
- 72 files · ~49,837 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 4 file(s) not represented in the graph (top: (none) 3, .css 1)

## Summary
- 567 nodes · 1260 edges · 21 communities (15 shown, 6 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 8 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `56bf5c19`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- imap.ts
- SettingsDrawer.tsx
- MessageReader.tsx
- client/package.json
- server/package.json
- App.tsx
- compilerOptions
- compilerOptions
- MailError
- RightSidebar.tsx
- webmail/package.json
- Boîte mail (webmail)
- EmptyState.tsx
- AGENTS.md
- types/index.ts
- meetingDetect.ts
- MessageItem.tsx

## God Nodes (most connected - your core abstractions)
1. `MailError` - 41 edges
2. `App()` - 38 edges
3. `request()` - 29 edges
4. `MessageReader()` - 28 edges
5. `react` - 22 edges
6. `jsonBody()` - 22 edges
7. `lucide-react` - 19 edges
8. `compilerOptions` - 19 edges
9. `compilerOptions` - 19 edges
10. `redact()` - 15 edges

## Surprising Connections (you probably didn't know these)
- `App()` --calls--> `ComposeModal()`  [EXTRACTED]
  webmail/client/src/App.tsx → webmail/client/src/components/ComposeModal.tsx
- `App()` --calls--> `Header()`  [EXTRACTED]
  webmail/client/src/App.tsx → webmail/client/src/components/Header.tsx
- `App()` --calls--> `MessageList()`  [EXTRACTED]
  webmail/client/src/App.tsx → webmail/client/src/components/MessageList.tsx
- `App()` --calls--> `MessageReader()`  [EXTRACTED]
  webmail/client/src/App.tsx → webmail/client/src/components/MessageReader.tsx
- `App()` --calls--> `RightSidebar()`  [EXTRACTED]
  webmail/client/src/App.tsx → webmail/client/src/components/RightSidebar.tsx

## Import Cycles
- None detected.

## Communities (21 total, 6 thin omitted)

### Community 0 - "imap.ts"
Cohesion: 0.07
Nodes (51): DEMO_ACCOUNT, demoGetKeywords(), demoGetMessage(), demoKeywords, demoListFolders(), demoListMessages(), DemoMessage, demoSetKeyword() (+43 more)

### Community 1 - "SettingsDrawer.tsx"
Cohesion: 0.12
Nodes (25): FilterBar(), FilterBarProps, MessageFilters, TOGGLES, SectionHeading(), SectionHeadingProps, DensityGlyph(), SettingsDrawer() (+17 more)

### Community 2 - "MessageReader.tsx"
Cohesion: 0.11
Nodes (30): lucide-react, attachmentUrl(), getMessageKeywords(), ComposeModal(), ComposeModalProps, buildFrameDocument(), buildFrameStyles(), buildGoogleCalendarUrl() (+22 more)

### Community 3 - "client/package.json"
Cohesion: 0.07
Nodes (35): autoprefixer, dompurify, postcss, react-dom, tailwindcss, @types/dompurify, @types/react, @types/react-dom (+27 more)

### Community 4 - "server/package.json"
Cohesion: 0.08
Nodes (33): cors, dotenv, imapflow, mailparser, nodemailer, @types/cors, @types/express, @types/mailparser (+25 more)

### Community 5 - "App.tsx"
Cohesion: 0.06
Nodes (68): ApiError, cancelReplyWithN8n(), DetectMeetingRequest, DetectMeetingResponse, detectMeetingWithAI(), ExtractTasksResponse, extractTasksWithN8n(), fetchFolders() (+60 more)

### Community 6 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, allowSyntheticDefaultImports, esModuleInterop, forceConsistentCasingInFileNames, isolatedModules, jsx, lib (+12 more)

### Community 7 - "compilerOptions"
Cohesion: 0.10
Nodes (20): compilerOptions, allowImportingTsExtensions, allowSyntheticDefaultImports, esModuleInterop, forceConsistentCasingInFileNames, lib, module, moduleResolution (+12 more)

### Community 8 - "MailError"
Cohesion: 0.06
Nodes (77): express, assertImapConfig(), config, here, redact(), resolveSmtp(), SmtpSettings, demoGetAttachment() (+69 more)

### Community 9 - "RightSidebar.tsx"
Cohesion: 0.27
Nodes (12): CompanionPanelType, DEFAULT_NOTES, DEFAULT_TASKS, loadStored(), NoteItem, RightSidebar(), saveStored(), addTask() (+4 more)

### Community 10 - "webmail/package.json"
Cohesion: 0.20
Nodes (10): concurrently, devDependencies, concurrently@^9.1.0, name, private, scripts, build, dev (+2 more)

### Community 11 - "Boîte mail (webmail)"
Cohesion: 0.18
Nodes (10): Architecture, Assistants IA et n8n, Boîte mail (webmail), Configuration, Dépannage, Fonctionnalités, Installation, Lancement (+2 more)

### Community 18 - "types/index.ts"
Cohesion: 0.09
Nodes (24): react, generateReplyWithN8n(), GmailLogo(), Header(), HeaderProps, SERVICES, MessageReaderProps, N8nReplyModal() (+16 more)

### Community 19 - "meetingDetect.ts"
Cohesion: 0.08
Nodes (30): addDays(), buildDate(), CONTEXT_TERMS, detectMeetingLocally(), escapeRegExp(), extractDate(), extractTime(), isNegated() (+22 more)

### Community 20 - "MessageItem.tsx"
Cohesion: 0.13
Nodes (23): ErrorState(), ErrorStateProps, DisplayDensity, MessageItem(), MessageItemProps, MessageList(), MessageListProps, ScrollSpinner() (+15 more)

## Knowledge Gaps
- **6 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `types/index.ts` to `SettingsDrawer.tsx`, `MessageReader.tsx`, `client/package.json`, `App.tsx`, `RightSidebar.tsx`, `MessageItem.tsx`?**
  _High betweenness centrality (0.044) - this node is a cross-community bridge._
- **Should `imap.ts` be split into smaller, more focused modules?**
  _Cohesion score 0.07407407407407407 - nodes in this community are weakly interconnected._
- **Why does `lucide-react` connect `MessageReader.tsx` to `SettingsDrawer.tsx`, `client/package.json`, `App.tsx`, `RightSidebar.tsx`, `types/index.ts`, `MessageItem.tsx`?**
  _High betweenness centrality (0.026) - this node is a cross-community bridge._
- **Should `SettingsDrawer.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.12310606060606061 - nodes in this community are weakly interconnected._
- **Why does `MailError` connect `MailError` to `imap.ts`?**
  _High betweenness centrality (0.025) - this node is a cross-community bridge._
- **Should `MessageReader.tsx` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Should `client/package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.07207207207207207 - nodes in this community are weakly interconnected._