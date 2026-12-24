/* The text `sample` writes: the categories of a new forum and its threads,
   the oldest first. All of it is invented and names no product, so it reads
   as the forum of any app. `by` is one of eight writers, 0 to 7, and each is
   one of the authors the app passed. Writer 0 answers for the team. */

/** A category `sample` adds to a forum that has none. */
export interface SampleCategory {
  name: string;
  slug: string;
  description: string;

  /** Archived once its threads are written. */
  archived?: boolean;
}

/** A reply of a sample thread, with the answers under it. */
export interface SampleReply {
  by: number;
  body: string;

  /** Days that pass before it, for a reply that comes long after the rest. */
  later?: number;

  /** What the writer changes the text to afterwards. */
  edit?: string;

  /** Why a moderator removed it. */
  removed?: string;
  answers?: SampleReply[];
}

/** A sample thread. `category` is the slug of a sample category. */
export interface SampleThread {
  category: string;
  by: number;
  title: string;
  body: string;
  pinned?: boolean;
  locked?: boolean;

  /** Why a moderator removed it. */
  removed?: string;
  replies: SampleReply[];
}

export const SAMPLE_CATEGORIES: SampleCategory[] = [
  { name: "Announcements", slug: "announcements", description: "News and release notes from the team." },
  { name: "General", slug: "general", description: "Anything that fits nowhere else." },
  { name: "Questions", slug: "questions", description: "Ask how to do something, and answer others." },
  { name: "Ideas", slug: "ideas", description: "Suggest a feature or an improvement." },
  { name: "Show and Tell", slug: "show-and-tell", description: "Share what you set up and how you use it." },
  {
    name: "Early Access",
    slug: "early-access",
    description: "Notes from the early access period.",
    archived: true,
  },
];

export const SAMPLE_THREADS: SampleThread[] = [
  {
    category: "announcements",
    by: 0,
    title: "Welcome to the community",
    body: "This is the place to ask questions, share what you are working on and tell us what to build next.\n\nSay hello in a reply and tell us what you use the product for.",
    pinned: true,
    replies: [
      { by: 1, body: "Hello everyone. I run operations for a small team and joined to see how others set things up." },
      { by: 2, body: "Hi all. Mostly here for the tips, and I will share what I can." },
      { by: 5, later: 24, body: "Late to this, but hello. The answers here have already saved me an afternoon." },
    ],
  },
  {
    category: "announcements",
    by: 0,
    title: "Community guidelines",
    body: "A few rules keep this place useful:\n\n- Search before you post. Your question may have an answer already.\n- One subject for each thread, with a title that says what it is about.\n- Be kind. Everyone here was new once.\n- Never post a password, a key or somebody else's personal details.",
    pinned: true,
    locked: true,
    replies: [],
  },
  {
    category: "early-access",
    by: 1,
    title: "First impressions after a week",
    body: "We moved our team over last Monday. Setup took about ten minutes and the import brought in everything except two attachments.\n\nThe one thing that slowed us down was the first load of the dashboard, which took several seconds each morning.",
    replies: [
      { by: 0, body: "Thank you for writing this up. The slow first load is fixed in this week's release." },
      { by: 3, body: "Same experience here. The import was the part I worried about and it was the easy part." },
    ],
  },
  {
    category: "early-access",
    by: 3,
    title: "Import from a spreadsheet skipped some rows",
    body: "I imported a sheet of 412 rows and 398 arrived. There was no error and I cannot see what the missing 14 have in common.",
    locked: true,
    replies: [
      {
        by: 0,
        body: "Did the skipped rows have an empty cell in the first column? That is the usual cause.",
        answers: [
          { by: 3, body: "They did. I filled the column and all 412 came in. Thanks." },
          { by: 0, body: "Good to hear. From the next release the import lists each skipped row with the reason." },
        ],
      },
    ],
  },
  {
    category: "questions",
    by: 2,
    title: "How do I export my data?",
    body: "I need a copy of everything for our accountant. Is there an export, and what format does it use?",
    replies: [
      {
        by: 0,
        body: "Open **Settings**, then **Data**, and choose **Export**. You get one CSV file for each kind of record, in a single download.",
        answers: [
          { by: 2, body: "Found it, thank you. Can it run on a schedule?" },
          { by: 0, body: "Not yet. There is an idea thread for scheduled exports where you can add your vote." },
        ],
      },
      { by: 4, body: "One thing to know: the export includes archived records too. Check the file before you send it on." },
    ],
  },
  {
    category: "ideas",
    by: 4,
    title: "Feature idea: keyboard shortcuts",
    body: "I do the same five things all day and reach for the mouse every time. Shortcuts for search, new record and save would help a lot.",
    replies: [
      { by: 5, body: "Yes please. Search and new record alone would cover most of my day." },
      { by: 1, body: "I would add a help panel that lists every shortcut, opened with the question mark key." },
      { by: 0, later: 12, body: "This is on our list. We will start with search, create and save, and add the help panel with them." },
    ],
  },
  {
    category: "questions",
    by: 5,
    title: "Can two people edit the same record at once?",
    body: "Two of us opened the same record yesterday and I am not sure whose changes were kept. What is supposed to happen?",
    replies: [
      { by: 0, body: "Both sets of changes are kept when they are in different fields. When two people change the same field, the later save wins and the earlier value is in the record's history." },
      { by: 5, body: "That matches what we saw. Good to know about the history." },
    ],
  },
  {
    category: "general",
    by: 6,
    title: "What does everyone use this for?",
    body: "Curious how different our setups are. We track client requests from first email to invoice.",
    replies: [
      { by: 1, body: "Scheduling and handovers between two shifts." },
      {
        by: 3,
        body: "Inventory for a small warehouse. It replaced three spreadsheets.",
        answers: [
          { by: 6, body: "Three spreadsheets sounds familiar. How long did the move take you?" },
          { by: 3, body: "A weekend, most of it spent cleaning up the old data." },
        ],
      },
      { by: 7, body: "Volunteer rosters for a community group. Far simpler than what we had." },
      { by: 2, body: "Hiring. Every applicant is a record and each stage is a status." },
    ],
  },
  {
    category: "general",
    by: 7,
    title: "Test post, please ignore",
    body: "Checking whether posts show up straight away.",
    removed: "A test post.",
    replies: [],
  },
  {
    category: "questions",
    by: 1,
    title: "Password reset email never arrived",
    body: "I asked for a password reset twice this morning and no email came. The address on my account is right.",
    replies: [
      { by: 0, body: "Please look in your spam folder first. If it is not there, tell me roughly when you asked and I will check what was sent." },
      { by: 7, body: "Same problem here. My address is on my profile if somebody can look it up.", removed: "Asked for an account lookup in public." },
      { by: 1, body: "It was in spam. I marked it as safe and the next one arrived normally." },
    ],
  },
  {
    category: "ideas",
    by: 3,
    title: "Dark mode for the dashboard",
    body: "I work late most days and the white dashboard is hard on the eyes. A dark theme that follows the system setting would be welcome.",
    replies: [
      { by: 6, body: "Agreed. Following the system setting is the right default." },
      { by: 4, body: "Charts need care in a dark theme. Please keep the colors readable for people who are color blind." },
    ],
  },
  {
    category: "show-and-tell",
    by: 2,
    title: "My weekly review setup",
    body: "Every Friday I open one saved view and go through it top to bottom:\n\n1. Everything overdue, oldest first.\n2. Everything waiting on somebody else.\n3. Everything I added this week and never touched again.\n\nIt takes twenty minutes and Monday starts clean.",
    replies: [
      { by: 5, body: "The third list is a good idea. I am copying it." },
      { by: 1, body: "How do you build the second list? I have no field for who a record is waiting on." },
      { by: 2, body: "A status named Waiting and a short note field. Nothing clever.", edit: "A status named Waiting and a short note field that says who. Nothing clever." },
    ],
  },
  {
    category: "questions",
    by: 4,
    title: "Is there a limit on file uploads?",
    body: "A 60 MB video failed to attach with no message. Smaller files work.",
    replies: [
      { by: 0, body: "A single file can be up to 50 MB. You are right that the message was missing, and that part is a bug we have now fixed." },
    ],
  },
  {
    category: "questions",
    by: 6,
    title: "How do I change the email on my account?",
    body: "My work address is changing next month. Can I change it myself or does an admin have to?",
    replies: [
      { by: 3, body: "You can do it yourself under your profile. It sends a link to the new address and changes nothing until you open it." },
      { by: 6, body: "Done in a minute. Thanks." },
    ],
  },
  {
    category: "ideas",
    by: 5,
    title: "Scheduled exports",
    body: "We export the same data on the first of every month. An export that runs by itself and emails a link would remove one more reminder from my calendar.",
    replies: [
      { by: 2, body: "Adding my vote. Monthly is what we need as well." },
      { by: 7, body: "Weekly for us, so please make the interval a choice." },
    ],
  },
  {
    category: "general",
    by: 3,
    title: "Tips for onboarding a new teammate",
    body: "Somebody joins us next week. What do you show a new person first so they are not overwhelmed?",
    replies: [
      { by: 1, body: "One saved view with only their own work. Everything else can wait a week." },
      { by: 6, body: "I pair with them for the first hour and let them do the clicking." },
      { by: 4, body: "Write down your status names and what each one means. That page gets read more than anything else we have." },
    ],
  },
  {
    category: "announcements",
    by: 0,
    title: "Release notes: faster search and bulk edit",
    body: "Out today:\n\n- Search answers as you type and looks inside notes.\n- Select several records in a list and change a field on all of them at once.\n- The import reports each row it skipped, with the reason.",
    replies: [
      { by: 4, body: "Bulk edit is the one I was waiting for. Thank you." },
      { by: 7, body: "Search inside notes works well. It found a record from last spring in a second." },
    ],
  },
  {
    category: "questions",
    by: 7,
    title: "Search does not find words inside attachments",
    body: "Search finds words in titles and notes, but nothing that is inside an attached document. Is that expected?",
    replies: [
      { by: 0, body: "Yes, for now. Search reads titles, notes and comments. Attachments are not read." },
      { by: 7, body: "Understood. I will put a short summary in the notes then." },
    ],
  },
  {
    category: "ideas",
    by: 1,
    title: "Let me pin a record to the top of a list",
    body: "There are two or three records I open every day. I would like to pin them above the rest whatever the sort order is.",
    replies: [],
  },
  {
    category: "show-and-tell",
    by: 6,
    title: "A simple way to track requests",
    body: "Our request list has four statuses and nothing else: New, Doing, Waiting, Done. We tried seven and nobody could remember the difference between three of them.",
    replies: [
      { by: 2, body: "We went through the same thing. Fewer statuses and a note field beat a long list." },
      { by: 5, body: "Do you ever reopen something that is Done?" },
      { by: 6, body: "Rarely. When we do it goes back to New, so it gets looked at again from the start." },
    ],
  },
  {
    category: "questions",
    by: 2,
    title: "Can I undo a bulk edit?",
    body: "I changed the owner of about 80 records and picked the wrong person. Is there an undo?",
    replies: [
      {
        by: 0,
        body: "For ten minutes after a bulk edit there is an **Undo** link in the bar at the bottom of the list. After that, each record's history has the old value.",
        answers: [
          { by: 2, body: "I was past the ten minutes, so I filtered by the wrong owner and bulk edited them back. Worked fine." },
        ],
      },
    ],
  },
  {
    category: "general",
    by: 5,
    title: "Which browser works best?",
    body: "Half of our office uses one browser and half another. Has anyone seen a difference?",
    replies: [
      { by: 3, body: "None that I can tell, and I switch between two all day." },
      { by: 0, body: "We test on the current version of every major browser, on desktop and on phones. If something differs, please post it." },
    ],
  },
  {
    category: "ideas",
    by: 7,
    title: "Notification settings for each project",
    body: "I want every notification from the project I lead and almost none from the others. Today it is all or nothing.",
    replies: [
      { by: 1, body: "This would cut my email in half." },
    ],
  },
  {
    category: "questions",
    by: 3,
    title: "Times on reports are an hour off",
    body: "Since the weekend every time on my reports is one hour early. The same records show the right time on their own pages.",
    replies: [
      {
        by: 0,
        body: "Reports use the time zone of the workspace, and record pages use the one of your browser. Is the workspace set to a zone that did not change its clocks?",
        answers: [
          { by: 3, body: "That was it. The workspace was on a fixed offset. I set it to our city and the reports are right." },
        ],
      },
      { by: 6, body: "Thanks for asking this. Ours was wrong too and nobody had noticed." },
    ],
  },
  {
    category: "questions",
    by: 1,
    title: "How do roles and permissions work?",
    body: "I want a contractor to see one project and nothing else. Which role is that?",
    replies: [
      { by: 4, body: "Invite them as a guest and add them to that one project. A guest sees only the projects they were added to." },
      { by: 1, body: "Thank you, a guest is what I needed." },
    ],
  },
  {
    category: "ideas",
    by: 2,
    title: "An activity log for each record",
    body: "The history shows which fields changed. I would also like to see who opened a record and when, at least for the sensitive ones.",
    replies: [
      { by: 5, body: "Useful for audits. An option to turn it on for one project would be enough for us." },
      { by: 0, body: "Noted. Can you tell us more about the audit you need it for? It decides how long the log has to be kept." },
      { by: 2, body: "A yearly review, so twelve months would cover it." },
    ],
  },
  {
    category: "show-and-tell",
    by: 4,
    title: "How we cut our Monday meeting to fifteen minutes",
    body: "We stopped reading the list out loud. Everybody opens the same view before the meeting, and we only talk about records with the status Waiting.\n\nIt went from an hour to fifteen minutes in two weeks.",
    replies: [
      { by: 6, body: "Trying this next Monday." },
      { by: 3, body: "We do the same and put the view on the big screen, so nobody is looking at a laptop." },
      { by: 6, later: 7, body: "It worked. Twenty minutes the first time, with one long tangent." },
    ],
  },
  {
    category: "questions",
    by: 5,
    title: "Invite link expired before my teammate used it",
    body: "I sent an invite on Friday and on Monday the link said it had expired. How long does one last?",
    replies: [
      { by: 0, body: "An invite lasts 48 hours. Open **Members**, find the invite and choose **Send again** to make a new link." },
    ],
  },
  {
    category: "announcements",
    by: 0,
    title: "Planned maintenance on Saturday morning",
    body: "We are moving to larger database servers this Saturday between 06:00 and 06:30 UTC. Pages will be read only for a few minutes in that window. Nothing is needed from you.",
    locked: true,
    replies: [
      { by: 0, body: "The move is finished and took four minutes. Thank you for your patience." },
    ],
  },
  {
    category: "ideas",
    by: 6,
    title: "A better list view on a phone",
    body: "On a phone the list shows two columns and I scroll sideways for the rest. A card for each record, with the fields I choose, would work better.",
    replies: [
      { by: 7, body: "Yes. I check the list on the train every morning and the sideways scroll is the one thing I dislike." },
      { by: 2, body: "Please keep the swipe to change status if you redo it." },
    ],
  },
  {
    category: "questions",
    by: 7,
    title: "Duplicate records after an import",
    body: "I ran the same import twice by mistake and now have every record twice. Is there a quick way to clean up?",
    replies: [
      { by: 3, body: "Filter by the creation date of the second import, select all and archive. That is how I got out of the same mess." },
      { by: 7, body: "That did it. 230 duplicates gone in one go." },
      { by: 0, body: "For next time: an import with a column named `id` updates the records it matches and adds no copy." },
    ],
  },
  {
    category: "general",
    by: 4,
    title: "What is one small thing that saved you time?",
    body: "Mine: a saved view named Today that is the first thing I open.",
    replies: [
      { by: 1, body: "Templates for the three kinds of record we create most." },
      { by: 5, body: "Turning off every email notification except mentions." },
      { by: 2, body: "Typing a date as words. \"next friday\" works in every date field." },
      { by: 7, body: "I had no idea about dates as words. Thank you." },
    ],
  },
  {
    category: "questions",
    by: 2,
    title: "Is two-step sign-in available?",
    body: "Our security review asks for a second step at sign-in for every member. Can I require it for the whole workspace?",
    replies: [
      { by: 0, body: "Yes. Each member can turn it on under their profile, and an admin can require it for everyone under **Settings**, **Security**." },
    ],
  },
  {
    category: "ideas",
    by: 3,
    title: "Saved filters",
    body: "I build the same filter of four conditions several times a day. Let me save it with a name and share it with the team.",
    replies: [
      { by: 4, body: "And let me set one as the default for a list." },
      { by: 1, body: "Sharing matters most to me. Today I send screenshots of my filters." },
      { by: 0, later: 9, body: "Saved filters are in the next release, with sharing and a default for each list." },
    ],
  },
  {
    category: "questions",
    by: 6,
    title: "Printing a report cuts off the last column",
    body: "When I print a report with eight columns, the last one is missing on paper. On screen it is fine.",
    replies: [
      { by: 5, body: "Try landscape in the print dialog. That fixed it for me." },
      { by: 6, body: "Landscape works. It would be good if wide reports chose it by themselves." },
    ],
  },
  {
    category: "show-and-tell",
    by: 1,
    title: "Color coding by status",
    body: "We gave each status a color and now the list reads at a glance: grey for New, blue for Doing, amber for Waiting and green for Done.",
    replies: [
      { by: 3, body: "Simple and clear. Do you use red for anything?" },
      { by: 1, body: "Only for overdue. If everything can be red, nothing is." },
    ],
  },
  {
    category: "questions",
    by: 4,
    title: "Can I move a record to another project?",
    body: "A request was filed in the wrong project. I would like to move it with its comments and history.",
    replies: [],
  },
  {
    category: "ideas",
    by: 5,
    title: "Mention a person in a comment",
    body: "When I write a name in a comment, that person should get a notification and a link to the comment.",
    replies: [
      { by: 6, body: "This would replace half of our chat messages." },
      { by: 2, body: "With a way to mention a whole team, please." },
    ],
  },
  {
    category: "announcements",
    by: 0,
    title: "Release notes: saved filters and a card list on phones",
    body: "Out today:\n\n- Save a filter with a name, share it and set it as a list's default.\n- On a phone, a list shows a card for each record with the fields you choose.\n- Wide reports print in landscape.",
    replies: [
      { by: 3, body: "Saved filters with sharing. Thank you, this is a good release." },
      { by: 6, body: "The cards are much better on my phone." },
      { by: 7, body: "Swipe to change status still works on the cards. Thank you for keeping it." },
    ],
  },
  {
    category: "questions",
    by: 3,
    title: "Bulk edit is greyed out for me",
    body: "A colleague can select records and change them all. For me the button is grey. We have the same role as far as I can tell.",
    replies: [
      {
        by: 4,
        body: "Bulk edit needs the member role on the project itself. Could you be a guest on that one project?",
        answers: [
          { by: 3, body: "I was. Our admin changed it and the button works." },
        ],
      },
    ],
  },
  {
    category: "general",
    by: 7,
    title: "Feedback on the new navigation",
    body: "The new sidebar is cleaner, but I keep looking for Reports at the top where it used to be. Is it only me?",
    replies: [
      { by: 5, body: "Not only you. I got used to it after a couple of days." },
      { by: 0, body: "Thank you both. You can drag the entries of the sidebar into any order, and the order is kept for your account." },
      { by: 7, body: "Dragged Reports back to the top. All good." },
    ],
  },
  {
    category: "questions",
    by: 1,
    title: "How do I delete my account?",
    body: "I am leaving the company at the end of the month. What happens to my records, and how do I remove my account?",
    replies: [
      { by: 0, body: "An admin removes you under **Members**. Your records stay and can be given to another member in the same step." },
    ],
  },
  {
    category: "ideas",
    by: 4,
    title: "Preview an import before it is saved",
    body: "Show me the first twenty rows as they will be saved, with the columns matched, before anything is written.",
    replies: [],
  },
  {
    category: "questions",
    by: 5,
    title: "Charts are empty since this morning",
    body: "Every chart on my dashboard shows no data today. The lists behind them are full.",
    replies: [
      { by: 0, body: "Thank you for the report. A change to the date filter went out this morning. Does a chart fill when you set its range to the last 30 days?" },
      { by: 5, body: "Yes, with the last 30 days it shows data. With This month it is empty." },
      { by: 6, body: "Same here, and the same thing brings the data back." },
    ],
  },
  {
    category: "show-and-tell",
    by: 2,
    title: "A dashboard for a team of five",
    body: "Four charts and nothing more: open by owner, opened against closed for each week, the oldest ten, and what is waiting on somebody outside the team.",
    replies: [],
  },
  {
    category: "questions",
    by: 6,
    title: "Where did the archive button go?",
    body: "Until last week there was an Archive button on every record. Now I cannot find it.",
    replies: [
      { by: 3, body: "It is in the menu with the three dots at the top right of the record." },
    ],
  },
];
