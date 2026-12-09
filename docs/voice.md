# Voice and words

How Blueprint Mail’s interface text reads. Follow it for every new or changed string: labels, buttons, errors, empty states, notices, `aria-label`s, tooltips and tab titles.

## Voice

1. **Reader.** An E-Board student answering shared mail, often on a phone between classes. Write as a capable teammate: short, direct, plain. The duck and Byte carry the warmth, so the words don’t joke, least of all in errors.
2. **Lead with the next step.** Say what happened to the reader, then what they can do. An error says what failed, whether their work is safe, and what to do next. An empty state says why it’s empty and gives one action.
3. **Contractions.** Use them everywhere: can’t, couldn’t, didn’t, isn’t, won’t, you’re. No "we" in errors, no "please", no "oops", no "successfully", no exclamation marks.
4. **Sentence case everywhere**, including buttons, menus, headings, tabs and tab titles. No em dashes, no spaced en dashes, no arrows in labels, no ALL CAPS.
5. **Buttons are verb + object** when the object isn’t obvious: "Save signature", "Delete template", "Discard draft". Never "OK", "Submit" or "Yes". An icon-only button’s name is the action ("Choose signature", "Discard draft"), never the icon.
6. **Conversation** is a thread. Never write "thread" in the interface.
7. **Message** is one item inside a conversation: "Collapse message", "3 messages".
8. **Email** is the medium and the thing you write: "New email", "email address", "every email you send". The Discord button stays "Open email" (set by the backend).
9. **Statuses** are exactly **Needs response**, **Waiting** (the other side owes a reply) and **Resolved**. Capitalise them in running text when you mean the status: "changed it to Waiting". The grouped list uses **Open** and **Resolved**. No assignment words: no "assign", "owner" or "claimed".
10. **Mailboxes.** In tight places (sidebar, row tags, tab titles) use the local part, "hello", and keep the domain for screen readers. In sentences and on the From line use the full address, "hello@sitblueprint.com", because that is what recipients see. Never "hello@" with a dangling at sign.
11. **People.** "The E-Board" is the group with access. Use a person’s name when the API gives one, and "Someone else" when it doesn’t. The signed-in person is "you". Don’t say "member", "user" or "the team".
12. **Sign-in words.** "Sign in" and "Sign out" are verbs; "sign-in" is the noun. A lapsed session is "Your session ended". The access group is named exactly: `eboard-mail`.
13. **States.** In progress is a bare -ing phrase ("Sending", "Saving", "Loading conversations"). Done is past tense ("Sent", "Draft saved on this device"). Failed is "Not sent" or "Couldn’t ...". Unknown is "Not confirmed". Retry is always "Try again".
14. **Quotes and apostrophes.** UI text uses curly quotes and apostrophes: No results for “zebra”, Delete “Sponsor thank-you”?, can’t, you’re. Quote what people typed or named. Code, attribute values that aren’t read aloud, JSON and log messages keep straight quotes.
15. **Length and shape.** Keep a sentence to 20 words or fewer, with one idea in it, a subject and a verb. Name a person when the reader gains from knowing who acted: "Bob Ruiz replied". When the app is the actor, or the actor is obvious, lead with the outcome instead of making Blueprint Mail the subject: "Your default signature is added to new emails and replies", "Remote images are blocked", "Nothing was sent", "wasn’t saved". No "not X but Y" framing and no forced lists of three.

## Only say what the code does

Before writing a promise, check the code path behind it.

- "Your draft is still here" only where the composer keeps it: failed sends, offline sends and conflicts. Sending while offline fails at once and nothing is queued.
- "Saved on this device" only for what is in `localStorage` (drafts, per signed-in person).
- "You can’t undo this" on every delete. Trash is the one way back: a conversation moved to Trash can be restored for 30 days, then it’s deleted for good, so say "deleted for good" with its date and never "deleted" alone for something still in Trash.
- Search reads names, addresses, subjects and the latest message preview, not whole message bodies.

## Counts and lists

- Plurals go through `plural()` and `pluralForm()` in `src/lib/format.ts` (`Intl.PluralRules`), never `n === 1 ? "" : "s"`. A text count such as "100+" is plural.
- The Unread and Needs response counts come from the newest 100 conversations. When more exist they are lower bounds: `countText()` shows "55+" and `spokenCount()` reads "at least 55" ("at least 55 need a response"). Exact counts show as they are.
- Lists of names go through `listText()`: "a, b and c", with no comma before "and".
- Build each sentence whole with its values in place. Don’t glue fragments around a number.

## Tab titles

`documentTitle()` in `src/app/title.ts`: the page, then the app, with the Needs response count in front when it is above zero. "(3) Needs response · Blueprint Mail", "(55+) Needs response · Blueprint Mail" when the count is a lower bound, "Re: Tutor matching · Blueprint Mail", "Settings · Blueprint Mail", "Sign in · Blueprint Mail".

## Word list

| Use | Not |
| --- | --- |
| conversation | thread |
| message (one item in a conversation) | email, when you mean one item |
| email (the medium, or something you write) | mail, e-mail |
| Resolved | Settled, closed, done |
| Waiting | pending, on hold |
| Needs response | open, unanswered |
| the E-Board, everyone on the E-Board | the team, members, users |
| Someone else | another member, another user |
| you, your | the user, my (except "Use as my default", "Save my version") |
| Blueprint Mail (the app) | the system, the platform |
| the mail service (the API behind it) | the server, the backend |
| mailbox | account, inbox (for hello@ and the others) |
| Mailbox menu | workspace switcher |
| choose (a mailbox, a signature) | pick, select (keep "select" for selecting text) |
| Try again | Retry |
| shows up here | will appear here |
| sign in, sign out (verbs); sign-in (noun) | log in, login, log out |
| Couldn’t ... | Could not ..., Failed to ..., Unable to ... |
| Not confirmed | Could not confirm |
| Delete | Remove (for signatures and templates) |
| Remove {file} | Delete (for an attachment not yet sent) |
| Discard draft | Delete draft |
| Move to Trash, Restore (conversations) | Delete, archive, recover |
