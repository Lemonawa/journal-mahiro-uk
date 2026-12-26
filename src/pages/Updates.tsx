import PageHeader, { PAGE_COLUMN } from '../components/PageHeader';
import { dateLocale, tr } from '../lib/i18n';

/* What has changed on the site, day by day, newest first: opened from
   Settings, About. It is written here by hand, in the reader's words and not
   the commit log's, and only what a reader would notice goes in. A new day is
   a new entry at the top; each line is a tr() written out in full, so
   scripts/check-i18n.mjs sees the ones still waiting for their Chinese. */

interface Day {
    /** The day, as 2026-12-02. */
    date: string;
    lines: string[];
}

const days = (): Day[] => [
    {
        date: '2026-12-26',
        lines: [tr('Doses you regularly take together can be saved as a pack, each with its own route and usual amount, so you can pick and log them all at once from the dose form or save a session as a pack.')],
    },
    {
        date: '2026-12-25',
        lines: [tr('In a session’s chart and its saved timeline picture, a dose taken before the last one wore off is marked on the curve it adds to, not on the baseline, and a faint line shows how the curve would have gone without it.'), tr('Lithium carbonate now draws a body-level curve from its 24-hour half-life and carries lithium’s interaction warnings.'), tr('A dose isn’t called over until the longest time its source gives has passed. Until then it says “May still be active” and the latest it can last, and so does the reminder when you log the same thing again. A session ends then too.'), tr('Time curves can have a paler shade after them, from where they usually end to the longest time the source gives: in the journal, on a substance’s page and in a session’s picture. It’s off by default, and Settings, Features can turn it on.'), tr('The journal no longer says that all of it is over while it’s still loading, or when there’s no data on how long something lasts.'), tr('Now and Overview also show what’s still active from an earlier session, and check it for mixing with what’s been taken since.'), tr('Alcohol isn’t over before the blood alcohol estimate is back to zero, worked out for 60 kg until your body weight is set. That estimate no longer burns anything off in the sober hours between two drinks.'), tr('Medicines with only a half-life on record no longer get an end time in the journal: it was when the body is rid of them, not when they stop working.'), tr('Someone watching over a long session goes on seeing it more than 12 hours after its last dose.'), tr('On a phone, the site’s address no longer sits at the top of every page. Settings, General can turn it back on.'), tr('On the search page, the line under the field rises into the time curve of the result that’s marked, and bends into the next one’s as you type or move down the list.'), tr('Until something is logged, the journal has a single line going slowly by, in the shape of one substance’s time curve after another.'), tr('The intro shows one large formula at a time: it comes apart into its atoms, and they travel to make the next. Switching the language answers at once.'), tr('Lists that change, such as search results, ease to their new height again, instead of jumping.'), tr('Scrolling the page with a finger that lands on a dose scale, or on the scale for how it feels, no longer changes it. When logging a dose, a tap on the scale no longer does either: slide sideways along it.')],
    },
    {
        date: '2026-12-24',
        lines: [
            tr('Mianserin is now in the catalogue (with its timing from Timmer et al., 1985) and added to the Drug levels tab’s reference list against the AGNP 2017 range.'),
            tr('In a session’s chart and its saved picture, a long curve stops at the right edge instead of running on past it, and a medicine drawn from its half-life no longer squeezes the shorter curves into a corner.'),
        ],
    },
    {
        date: '2026-12-23',
        lines: [tr('Tizanidine’s doses are in mg, as they should be: they were shown in μg, a thousand times too small.'), tr('Ibuprofen, naproxen, paracetamol, aspirin, citalopram and naloxone show the doses on their labels, instead of levels from Light to Heavy.'), tr('Where a source gives no dose above Common, the dose ruler stops there and says so, instead of showing Strong, Heavy and Extreme it had worked out itself. PMMA and ibogaine are two of these.'), tr('Where Oyama works out one of a substance’s levels because its source leaves it out, the lines under the dose ruler name that level.'), tr('4-HO-MPMI and DOiP no longer call an ordinary dose “Below threshold”: their threshold is in μg and was read as mg.')],
    },
    {
        date: '2026-12-22',
        lines: [tr('On Overview, switching between 30 days, 12 months and All is smooth on a phone: the dots no longer make it stutter.'), tr('There is an Android version to try: Settings, About, has the link to download it.'), tr('On Overview, the chart’s bars are slimmer.'), tr('On Overview, when you switch between 30 days, 12 months and All, each substance’s dots glide to their new places and the card eases to its new height, instead of jumping between one row and two.'), tr('Opening the site, or the app on your Home Screen, now shows its picture over a small curve that writes itself until the first page is ready, instead of a blank page. With a lock or a plain name on, only the curve shows.')],
    },
    {
        date: '2026-12-21',
        lines: [tr('Hu Jintao’s page has a lollipop to give him beside what else he’s called, as 寻寻’s does, one a day, with its own count.'), tr('3,4-MD-PCPy, also written MDPCPY, has a page: a new dissociative, with the dose, the times and the binding figures FreeODwiki gives it, and a note at every turn that the reports behind them are few.'), tr('寻寻’s and Hu Jintao’s pages have a Share button, as a substance’s page does.'), tr('On his birthday, a button under the search field opens Hu Jintao’s page. A search for Hu Jintao, 胡锦涛 or hjt finds it too, with his portrait, his life and the offices he held, and on the day pixel balloons rise up the page as it opens, and a cake beside the heart says happy birthday.'), tr('Memantine’s page has a warning that it commonly causes dizziness, from its FDA label.'), tr('Amantadine’s page has the same warning about dizziness, from its FDA label.')],
    },
    {
        date: '2026-12-20',
        lines: [tr('Going back by swiping in from the edge of the screen now shows the page you go back to once, instead of the page you left sliding away a second time.')],
    },
    {
        date: '2026-12-16',
        lines: [tr('A substance’s Interval and weekly charts are drawn at the size of the page, as smooth lines that start where its uses do. A press and a slide along them reads each use or week.'), tr('When you move along a chart, the time in its reading still rolls, but each roll is as quick as your movement, so it keeps up with the line instead of falling behind, and minutes go from 59 to 00 without passing through 60 to 90.'), tr('On a session’s page, Doses comes right under the chart and before Feelings, and the name and place fields sit at the bottom, above Delete this session.'), tr('In the journal, a dose, a weighing or a drug level that is folded shut, and the Add form when closed, now fold away smoothly instead of disappearing at once.'), tr('In the journal, a substance that was sage green, sand yellow or olive is now mint green, pink or pale blue, and substances added from now on are given these colours too.'), tr('On an iPad held sideways or a computer, the session on the right of the Log tab now ends at the bottom of the screen, so its end can always be scrolled to, and it no longer slides up and leaves an empty space below at the end of a long list.')],
    },
    {
        date: '2026-12-15',
        lines: [tr('On Overview, each substance card says how many days apart it was used over the last 4 weeks, in coral when that is clearly shorter than before. A substance’s history shows the days between uses and the amount each week over the last 12 weeks, both as lines.'), tr('Warnings sit on pale pink paper in broad slanted stripes, with a coral bar down the left.'), tr('The site has a new round picture, with the cat ears touching its edge, and the app on your Home Screen has a new icon.'), tr('On a phone, the three figures at the top of a substance’s history no longer run into each other when the time since the last dose is long.'), tr('On a session’s page, the name and place fields are the same width and sit closer together, with the pin at the start of the place and Pin location on its line.'), tr('In the Log tab, List, Calendar and Map now sit in one drawn icon at the end of the Sessions heading, which opens out into the three when pressed.'), tr('On an iPad held sideways or a computer, the Log tab shows the sessions on the left and the one you choose on the right, and the session page and a substance’s history are as wide as the rest of the journal.'), tr('In Chinese, the doses of a controlled substance can be shown after ticking a disclaimer on its page, and hidden again in Settings.'), tr('Whatever moves or changes size across the site now settles on one smooth, slowing curve: tab underlines and range chips, switches, folds and the sidebar. Lists that change, such as the log between list, calendar and map, and search results, ease to their new height instead of jumping.'), tr('On a narrow phone, the times under Duration and the reading over its chart no longer run past the edge of the screen.')],
    },
    {
        date: '2026-12-14',
        lines: [tr('On a wide screen, the journal is wider, and Overview shows the substance cards three to a row.'), tr('On a wide screen, the Tolerance tab lists the substances on the left and shows the one you pick on the right, and its percentage appears once.'), tr('A journal exported from PsyLog can be imported in Settings, Data, Import a journal. In PsyLog and PsychonautWiki Journal files, the ratings, how full the stomach was, and doses in the newer Journal’s own units now come through too.'), tr('Pregabalin’s page has a warning from a reader’s letter: after long-term overdosing, they had seizures at doses that were not very large, the last of them leaving seven stitches in their face.')],
    },
    {
        date: '2026-12-13',
        lines: [tr('A new Drug levels tab in the journal keeps the blood level results of psychiatric medicines, such as lithium, valproic acid or clozapine, and shows each one against the reference range of the AGNP consensus guidelines. Turn it on in Settings, Features.'), tr('The HRT tab is no longer in the journal, and HRT files can no longer be imported. What was logged there stays saved in your journal and its exports.'), tr('In the calendar, each day\'s dots sit overlapped and spread apart when you point at the day with a mouse, and the grey fill behind it glides from day to day as you move along the month, and unfolds downward to list what was taken that day.')],
    },
    {
        date: '2026-12-12',
        lines: [tr('The name Oyama Journal beside the logo in the sidebar is larger.'), tr('The Christmas snow in the title bar carries on where it was when you go to another page, instead of starting its fall again.'), tr('Going back to a page puts it where you had scrolled it to, instead of at its top.'), tr('Opening the site, or the app on your Home Screen, now starts on the journal instead of search once you keep a journal here.'), tr('On Overview, each substance is a card, two to a row: when it was last used, its sessions as a big number and as a row of dots, and its tolerance now as a ring.'), tr('On Overview, the choice of 30 days, 12 months or All sits on the line of the Sessions heading, and weight is at the bottom with its chart over the same range.')],
    },
    {
        date: '2026-12-11',
        lines: [tr('Overview opens on the last 30 days.'), tr('Numbers that change on screen across the site now roll up or down to the new value with a small bounce: the dose ruler as you drag it, tolerance, HRT levels, chart readings, times, calculators and counts. A unit after a number slides over as the number gets longer or shorter.')],
    },
    {
        date: '2026-12-10',
        lines: [
            tr('On Overview, the session going on is now its curve, where each substance is, and what does not mix in one line. The mixing reasons, the full screen view, sharing and the emergency page are on the session’s own page.'),
            tr('On Overview, each substance is one row: its sessions over the same months or days as the chart, how many, and its tolerance now. Pressing a column of the chart makes the count and every row read that month or day.'),
            tr('Safer use is a new page, under Help in Search and in Settings: research first, testing with reagents and strips, dosage, a nasal spray calculator, routes, an allergy test, set and setting, not using alone, and aftercare.'),
            tr('A dose can be logged as taken over a while, such as a drink sipped over two hours; its curve runs on until after the last of it.'),
            tr('A swallowed dose can say how full your stomach was, and its curve starts later on a full one.'),
            tr('Once the substance and route are picked, the dose form lists the amounts you took before; one tap fills one in.'),
            tr('A dose can have a purity: the form logs the pure part of what was weighed.'),
            tr('Doses can be logged for someone else in the session; they\'re listed under that person’s name and never count towards your own tolerance, stats or warnings.'),
            tr('A session can have a place, and Pin location records where you are; Log shows sessions as a list, on a calendar, or on a map.'),
            tr('Importing a PsychonautWiki Journal file now brings its end times, stomachs, places, favourites, custom units and other people’s doses too.'),
            tr('The page of a substance controlled in mainland China says so under its CAS number.'),
            tr('In Chinese, a controlled substance shows no doses: no dose ruler, no usual dose in lists, no measuring in a liquid, no dose link and no street names.'),
            tr('Asked in Chinese, the Telegram bot gives no dose for a controlled substance.'),
            tr('The intro’s last line in Chinese now says the site is for looking things up and keeping records, and that drug use is illegal in mainland China.'),
            tr('od.mahiro.uk and trip.mahiro.uk are closing and lead to journal.mahiro.uk.'),
            tr('A source’s name, such as PubChem, is no longer split across two lines; it moves to the next line whole.'),
            tr('The journal opens on Overview: the session going on with its curve, HRT and weight, tolerance up to today, and what was Stats. Each thing is now in one place: Stats is part of Overview, and Log is the list of sessions.'),
            tr('On a phone, the intro now suggests adding the site to the Home Screen, right after the language.'),
            tr('Opened from the Home Screen on an iPad, the app no longer slips down and leaves an empty band at the top.'),
            tr('Pulling the page down at the top no longer drags it away from the sidebar; it stays put.'),
        ],
    },
    {
        date: '2026-12-09',
        lines: [
            tr('Gabapentin’s page has warnings from its label: what opioids and antacids do with it, driving, stopping, the kidneys, overdose, allergic reactions, mood and blood sugar.'),
            tr('Picking another substance on the Tolerance tab eases everything to it: the number counts, the marker slides along the scale, the curve bends into the new one and the calendar changes colour in place.'),
            tr('A session’s tolerance bars and the HRT level chart now ease to a new range too, instead of jumping.'),
            tr('On Stats, switching between 30 days, 12 months and All reshapes the chart instead of redrawing it: the count runs to its new number and the columns ease to their new heights, narrowing away or widening in.'),
            tr('The logo no longer blinks when you change the language.'),
            tr('The Weight tab draws a curve even from one weighing, up to today, with 30 d, 90 d, 1 y and All to choose from; switching eases the curve into the new range.'),
        ],
    },
    {
        date: '2026-12-08',
        lines: [
            tr('The tolerance curve can show 7 d as well as 30 d and 90 d, and switching between them slides the chart to the new range instead of redrawing it.'),
            tr('The Christmas lights stay where they hang when you open a page or go back, instead of sliding along with the page.'),
        ],
    },
    {
        date: '2026-12-07',
        lines: [
            tr('Notices such as Copied are a plain box with a thin border, without the shadow or the coloured edge.'),
            tr('Switches, the reading box on charts, the dose dial, the colour dots in the structure legend and the intro’s icon lose their shadows too, and are flat.'),
            tr('Nothing on the site floats up or down any more: notices, warnings, prompts and the intro’s words fade in where they stand, and the dose level’s name no longer drops into place.'),
            tr('A combination now shows when one medicine changes how fast the body clears another through a liver enzyme, so the other builds up or wears off sooner; each substance’s page lists the enzymes it uses and the ones it slows or speeds. From the FDA’s table.'),
        ],
    },
    {
        date: '2026-12-06',
        lines: [
            tr('Journal has a Tolerance tab: an estimate of how tolerant each thing you take has left you, as a percentage on a curve that runs ahead to show it fading, with the days it drops to half and is back to normal, and a calendar of the days you used it.'),
            tr('Journal has an HRT tab with what Oyama’s HRT Tracker does: log estradiol, testosterone, cyproterone and other HRT doses and see the estimated hormone level now and over time, on the Tracker’s own model.'),
            tr('Write down an HRT plan and each day’s doses show under Today, logged with one press; the curve is drawn ahead as the plan would carry it.'),
            tr('Blood test results are drawn on the HRT curve and the estimate is fitted to them, with the Tracker’s methods to choose from.'),
            tr('Say how much of each HRT medicine you have, and logged doses are taken off it, with the day it runs out.'),
            tr('A file exported from Oyama’s HRT Tracker can be imported, from the HRT tab or from Settings, Data.'),
            tr('HRT is off until you turn it on in Settings, Features. Turned on, it first asks which hormone you take, estradiol or testosterone.'),
            tr('In a session, write down how it feels as you go: a mark on Shulgin’s scale, a few words, or both. Each is drawn on the session’s chart at its time, so it reads against the curve.'),
            tr('Stats ends with a summary to copy: the last 7 or 30 days as plain text, with numbered days in place of dates and none of your notes unless you ask for them.'),
            tr('Each session in your journal is marked with a solid dot in each substance’s colour instead of a ring. Four or more sit round in a little pinwheel, up to ten, so every colour shows.'),
            tr('Settings, General lets you choose whether sessions are marked with solid dots or hollow rings.'),
            tr('Headings and labels across the site use plain terms: Duration, Onset, Recent, Popular, Daily medicines, First aid and the like.'),
            tr('ISRIB is in the catalogue: what it does to the stress response, the animal studies behind it, and the amounts people report taking, which are nobody’s clinical dose.'),
        ],
    },
    {
        date: '2026-12-05',
        lines: [tr('Searching 酸奶葡萄 finds tianeptine.')],
    },
    {
        date: '2026-12-03',
        lines: [
            tr('Every combination a source calls dangerous, unsafe or a caution can now say why, at length: the mechanism, what it looks like, what makes it worse and what to watch for.'),
            tr('69 mixing notes from TripSit’s chart that were still in English are in Chinese.'),
            tr('Chinese text on a warning sheet is set flush to both edges on a phone too.'),
            tr('Mix’s search results, the substances you add and its answer appear without moving, and so do the results when adding daily medicines.'),
            tr('What’s still active in your journal is one quiet line on Mix: Add, and its name.'),
            tr('Until 6 January the pixel cats wear Christmas hats with a sprig of holly, and each page’s title bar has a string of pixel lights and a little falling snow. It can be turned off in Settings, General.'),
            tr('Settings, General lets you choose each Christmas piece: which hat the cats wear (or none), the lights and the snow.'),
            tr('A faint pixel Christmas tree with presents under it stands behind the page, in the lower corner. It has its own switch in Settings, General.'),
            tr('The dose ruler has six levels, each with its own colour: Threshold, Light, Common, Strong, Heavy and a new Extreme, where effects may become impossible to control and can threaten life. Past Extreme the scale is drawn broken.'),
            tr('In Chinese the level 常见 is now 中度.'),
            tr('The list of levels under the dose ruler stays still as the amount moves, the level in use is washed in by pixel steps, and at Extreme the broken ticks twitch.'),
            tr('At Extreme the dose ruler’s number and the line under the scale turn crimson, and a warning under the level advises against the amount and says not to be alone and when to get emergency help.'),
            tr('On the dose ruler Threshold is drawn like every other level, in solid grey with upright ticks, and the coloured line beside the list of levels runs unbroken from Threshold to Extreme. Only the scale itself breaks at Extreme.'),
            tr('Under its levels the dose ruler says that Extreme is a level Oyama adds for harm reduction, one the source does not have.'),
            tr('The amount you type when logging a dose is shown on the same coloured scale as the dose ruler, broken past Extreme, and sliding along the scale changes the amount.'),
            tr('On Mix, the substances you add are drawn as their structures and joined by bonds in the colour of each pair’s risk, with every pair in a block of that colour underneath.'),
            tr('A substance’s Mixing section is a tidy grid of tiles, each with the other substance’s structure, grouped and coloured by risk in the same colours as the dose levels.'),
            tr('A substance drawn as itself shows its CAS number under its formula, and tapping it copies it. Search finds a substance by its CAS number too.'),
            tr('Words on buttons, tabs, menus and tappable rows can no longer be selected by accident, and a long press on them no longer brings up the copy menu. What there is to read can still be selected and copied.'),
        ],
    },
    {
        date: '2026-12-02',
        lines: [
            tr('This update log.'),
            tr('The tolerance chart explains how to read it, in a fold under the chart.'),
            tr('Search results appear without moving.'),
            tr('A session’s full-screen button is a small label in the corner of its chart.'),
            tr('Delete this session is an outlined button with a redrawn bin, and everything that can’t be undone asks first in the same quiet box.'),
            tr('A substance’s warnings sit together on one warm sheet, easier to read and no longer loud.'),
            tr('Sources everywhere are plain underlined links instead of chips.'),
            tr('A session is no longer called a night.'),
            tr('118 warnings that were half a sentence now say what to avoid and why.'),
            tr('Mix gives its answer in a thin grey box, a size smaller, with each pair’s explanation in quieter text under it.'),
            tr('Often looked up on Search is a row of outlined chips.'),
            tr('An empty Saved page has a line drawing, as an empty journal does.'),
            tr('Settings’ icons sit in a thin outlined box instead of a grey square.'),
            tr('The General settings have a new icon of four tiles.'),
        ],
    },
    {
        date: '2026-12-01',
        lines: [
            tr('A passkey signs in to an account and unlocks the journal.'),
            tr('Dose levels say when they come from recreational use, and mark what is above the label.'),
            tr('The introduction and Often looked up show substances that are legal to buy or be prescribed.'),
        ],
    },
    {
        date: '2026-11-30',
        lines: [
            tr('A session opens on its chart, larger, and it can fill the screen.'),
            tr('A session’s doses are grouped by product, in the colours of their curves.'),
            tr('A whole session can be deleted.'),
            tr('Some 730 more substances draw a curve, worked out from their timings and half-lives.'),
            tr('33 reference profiles show sourced evidence for dose, timing and safety.'),
            tr('Sugar, chlorphenamine, guaifenesin and SS Bron are in the catalogue.'),
        ],
    },
    {
        date: '2026-11-29',
        lines: [
            tr('A saved picture of a session can be given its own contents and colours.'),
            tr('Sharing shows only the current session; weight and daily medicines are left out unless chosen.'),
            tr('A site updated while a page is open asks to be reloaded.'),
            tr('A dose added from inside a session joins it.'),
            tr('Every substance’s Mixing section is complete, and what no source covers is labelled as AI’s estimate.'),
            tr('A guide to reading a chemical structure.'),
            tr('Tea, coffee, Monster Energy, vitamins, herbs, and 37 medicines for blood pressure and the heart are in the catalogue.'),
        ],
    },
    {
        date: '2026-11-28',
        lines: [
            tr('A structure opens on its own page, and the molecule turns in 3D.'),
            tr('A session is saved as a picture in one tap, and a recent dose is logged again in two.'),
            tr('A second dose of the same thing adds to the first.'),
            tr('The introduction opens on the language and closes on the disclaimer.'),
            tr('Water, oxygen, air and metformin are in the catalogue.'),
        ],
    },
    {
        date: '2026-11-27',
        lines: [
            tr('The site opens without a connection.'),
            tr('A page for emergencies.'),
            tr('A dose too small to weigh is worked out in a liquid, and logged in mL.'),
            tr('Every substance has its own link preview.'),
        ],
    },
    {
        date: '2026-11-26',
        lines: [
            tr('The site speaks 正體中文 and 简体中文.'),
            tr('Each substance says how it works, what it is used for and its side effects, and shows its formula.'),
            tr('Case reports have their own pages.'),
            tr('A session shows the tolerance its doses left.'),
            tr('An essay, A Borrowed Spring, and the credits.'),
        ],
    },
    {
        date: '2026-11-25',
        lines: [
            tr('Oyama Journal opens: a reference, a mix checker and a dose journal.'),
            tr('An account keeps the journal in sync across devices, encrypted end to end.'),
            tr('Two-step sign-in.'),
            tr('Body weight is logged beside the doses.'),
        ],
    },
];

/** A day as the reader's language writes it: 2 December 2026, 2026年12月2日. */
const dayText = (date: string) =>
    new Date(`${date}T00:00:00`).toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric' });

/** The newest day in the log, for the row that opens it. */
export const latestUpdate = () => dayText(days()[0].date);

export function UpdatesPage() {
    return (
        <div className="relative md:pb-32">
            <PageHeader backTo title={tr('Update log')} />
            <div className={`${PAGE_COLUMN} mt-3 space-y-8 pb-8`}>
                {days().map(day => (
                    <section key={day.date}>
                        <h2 className="group-heading mb-2">
                            <time dateTime={day.date}>{dayText(day.date)}</time>
                        </h2>
                        <ul className="space-y-2 text-sm leading-relaxed text-[var(--text)]">
                            {day.lines.map(line => (
                                <li key={line}>{line}</li>
                            ))}
                        </ul>
                    </section>
                ))}
            </div>
        </div>
    );
}
