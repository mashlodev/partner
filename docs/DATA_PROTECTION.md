# Data protection

How this app meets Jamaica's Data Protection Act 2020, and what the person who runs it must do. Section numbers are from [the Act](https://japarliament.gov.jm/attachments/article/339/The%20Data%20Protection%20Act,%202020.pdf). The Regulations under it were not checked. This is a working record, not legal advice.

"The operator" below is whoever runs this copy of the app and controls its database. Don't write their personal details in this file, because the repository is public.

## For the operator to do

| What | Why | Done |
|---|---|---|
| Ask the Office of the Information Commissioner whether you must register, and register if so | Personal data can't be processed without registration unless an order exempts it (s. 15). Section 41 exempts a person's own household affairs. Running an app for other people may not count as that. | ☐ |
| Ask whether you need a data protection officer | Needed for large-scale processing, sensitive data and some other cases (s. 20). A breach report asks for their contact details. | ☐ |
| Choose a contact for privacy requests and set `VITE_PRIVACY_CONTACT` | People need somewhere to send requests. It will be public, so use an address made for this. | ☐ |
| Send the yearly impact assessment if you are registered | Due within 90 days of the end of each calendar year (s. 45) | ☐ |
| Turn on two-step sign-in for GitHub and Supabase | Those two accounts can reach everything | ☐ |

## What is kept

| Data | Whose | Why | Who can see it |
|---|---|---|---|
| Name | Banker and members | To say who threw and who draws | Everyone in that partner. The banker's name also shows to anyone with the partner code. |
| Phone number (optional) | Banker and members | So the banker can reach them | That person and the banker |
| Hands, slots, throws, draws, reasons | Banker and members | The record itself | Everyone in that partner |
| Payment references | Whoever paid | To match a payment | That person and the banker |
| When terms were accepted, and a log of changes | Banker and members | Proof, and to show tampering | Everyone in that partner |
| Codes and keys | Banker and members | To open a partner | Nobody. Stored as slow hashes. |
| Marks for phones and internet connections | Anyone who tries a code | To stop guessing | Nobody. Stored as keyed hashes. |
| Reminder address (optional) | People who turn on reminders | To send them | Nobody in the app |

No bank details, cards or ID are asked for. There are no adverts, trackers or analytics.

## Where it is, and sending it abroad

- **Supabase** holds the database in the United States.
- **GitHub** serves the app's files. It receives visitors' internet addresses, but no partner records.
- **Apple, Google, Microsoft or Mozilla** deliver reminders, encrypted so that only the phone can read them.

Data may leave Jamaica only if the other country protects it adequately, or in one of the cases in section 31(4). This app relies on the first of those cases, the person's consent:

- People who join in the app are told that their details are stored in the United States, and their acceptance is saved with the date.
- Members the banker adds agree the first time they open the partner, and that is saved too. Until then, and for anyone who never uses the app, there is only the banker's word: the app tells the banker to ask them first. This is the weakest point, so raise it with the Commissioner's office.

## How long it is kept

| Data | Kept |
|---|---|
| Partner records | Until someone asks for deletion. They aren't deleted automatically. |
| Phone number | Until the person or the banker deletes it, at any time |
| Name | Until it is deleted after the partner ends or the person is replaced. It becomes "Former member" and a number. |
| Payments and the change log | Kept after a name is deleted, because the other members' records depend on them |
| Counts of wrong codes | About an hour |
| Requests to join that weren't approved | Until the partner starts |
| Requests for a new banker key | They stop working after 3 days |
| Reminder address | Until reminders are turned off, the code or key is replaced, the name is deleted, or the phone's address stops working |

A name typed into a reason isn't removed by "Delete my name". Database backups, where the plan has them, keep deleted details until they expire.

## When someone asks

People may ask what is held about them, or ask for a correction. **Answer within 30 days** (ss. 6 and 13).

1. Check who is asking. Their member code, or their banker confirming them by phone, is enough. Don't ask for ID.
2. To see their details: the app shows them their own record. If they can't open it, the banker can.
3. To correct a throw or a draw: the banker reverses it and records it again. Both stay in the log.
4. To delete: Profile, then "My details". The banker can do it for someone who doesn't use the app.
5. Write down the date asked, what was asked and the date answered. Keep that somewhere private.

## After a breach

A breach is anything that lets someone see, change or lose personal data when they shouldn't. Examples are a leaked secret key, someone getting into the Supabase or GitHub account, or a fault that shows one partner to another.

**You have 72 hours from when you become aware of it to report it to the Commissioner** (s. 21(3)). You must also tell each person affected (s. 21(5)). The Act leaves the time limit for that to the Regulations. [One legal guide](https://chambers.com/practice-guides/guides/data-protection-privacy-2026/jamaica/law-and-practice) gives 72 hours for that as well, so plan for 72 hours for both. Not reporting is an offence.

**First hour: stop it**

1. Write down the time you found out, and what you saw. The 72 hours start here.
2. Close the way in:
   - A leaked Supabase secret key: replace it under Project Settings, API Keys.
   - An account someone else got into: change its password, sign out other sessions and turn on two-step sign-in.
   - Reminder keys: run `npm run reminders:setup -- <project ref> --replace`.
   - A fault in the app that you can't fix at once: pause the project in Supabase. The app stops for everyone, but no records are lost.
   - One banker's key: they can replace it in the app under "Lost your key".
3. Don't delete anything. Save the Supabase and GitHub logs, because they expire.

**First day: work out what happened**

4. List which partners, how many people and which kinds of data. Check whether records were changed with `select partner_code, app.broken_link(id) from app.partners`. Any number in the second column is where a log was altered.
5. Decide what could happen to people because of it, such as scam calls to the phone numbers.

**Before 72 hours: report**

6. Report to the [Office of the Information Commissioner](https://oic.gov.jm). Don't wait until you know everything. The report must give:
   - what happened
   - what kind of breach it was, how many people, and which data and how much of it
   - what you have done or will do about it
   - the consequences
   - your data protection officer's name, address and contact details
7. Tell each person affected. Ask bankers to pass it on, since they have the phone numbers. You can use this:

   > On [date] we found that [what happened] in the Partner app. Your [name, phone number, payment records] may have been seen by someone who shouldn't have. We have [what you did]. You should [what they can do, such as ignore calls asking for money]. No bank details were involved, because the app doesn't keep them. Questions: [contact].

**Afterwards**

8. Record the facts, the effects and what was done, and keep it privately.
9. Fix the cause and add a test for it.

## Practice

Read the breach steps once a year and check that you can still sign in to Supabase and GitHub.
