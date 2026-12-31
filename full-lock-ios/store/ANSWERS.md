# Answers for the forms in App Store Connect

## Age rating

| Question | Answer |
| --- | --- |
| Parental controls | No |
| Age assurance | **Yes** (the app asks for an age range before online play) |
| Unrestricted web access | No |
| User-generated content | **Yes** (liveries and names at online meets) |
| Social media | No |
| Messaging and chat | **Yes** (players at a meet can send each other ready-made phrases; there is no free chat) |
| Advertising | No |
| Location shared with others | No |
| Dating | No |
| Profanity or crude humour, horror, mature themes, sexual content, nudity | None |
| Alcohol, tobacco, drugs | None |
| Medical or treatment information | None |
| Cartoon or fantasy violence, realistic violence, guns or other weapons | None |
| Contests | **Infrequent** (players can challenge each other to a race; nothing of real value is won) |
| Simulated gambling, gambling, loot boxes | None |

About violence: cars bend and lose parts in a crash, motorcycle riders fall off and get back on, and in free roam the police chase speeders, but nobody in the game is ever hurt or attacked, and Apple's question is about people or animals being harmed. Should a reviewer see it differently, change that line to Infrequent; the rating then becomes 9+.

The result should be 4+, in some countries higher because of the online part. You may choose a higher age yourself; since online play starts at 13, that is a reasonable choice if you want to be careful.

## App privacy

**Without accounts:** choose **Data Not Collected**. Online play sends things straight from device to device, and nothing is kept.

**With accounts:** choose **Data collected**, and these three. For each: used for **App Functionality** only, **linked** to the player, **not** used for tracking.

| Data type | What it is |
| --- | --- |
| Contact Info: Email Address | the address of the account |
| Identifiers: User ID | the random account number |
| User Content: Gameplay Content | the garage saved in the account |

Privacy policy URL: as in LISTING.md. "User privacy choices URL": leave empty.

## Export compliance

Answered by the app itself (`ITSAppUsesNonExemptEncryption` is off). It only uses the encryption that is built into iOS, for connections, plus digital signatures.

## Content rights

"Does your app contain, show, or access third-party content?" **Yes**, and you have the necessary rights. RIGHTS.md has the list.

## Advertising identifier (IDFA)

No.

## Price and availability

Free. Under **Availability**, untick Mac and Apple Vision Pro: the game was not tried there. Leave out mainland China; games need a licence number there.

## Digital Services Act (European Union)

You have to say whether you are a trader. Somebody who makes a free game without ads as a hobby is usually not one. If you are, Apple shows your address and phone number in the EU. Decide this one yourself; without an answer the app is not offered in the EU.
