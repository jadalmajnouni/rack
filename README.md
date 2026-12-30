# Rack

A virtual wardrobe that runs in the browser. Photograph your clothes once, and Rack builds outfits for the weather and the occasion, shows what your wardrobe is good and bad at, and works out which missing piece would add the most new outfits.

**[Open Rack](https://jadalmajnouni.github.io/rack/)**

![The outfits screen](docs/outfits.png)

No install and no account needed. Photos are stored in your browser and stay there unless you choose to sign in.

## What it does

- **Closet.** Your clothes on a rail, or in a grid. Add photos, one piece per photo. Each piece is cut out of its background, its colours are read, and it gets a first guess at what it is. You confirm or correct it with one tap.
- **Outfits.** Pick the occasion and the temperature and get ranked outfits, each with the reasons behind its score. Tap a piece to build around it. Save the ones you like and log what you wore.
- **Styles you like.** Paste the link of a public Pinterest board or profile, or add screenshots. Rack reads the colours, shows what you own that fits and which colours you lack, and ranks outfits towards them. Boards are checked for new pins when Rack opens. Claude can read the pictures too, for free (see below).
- **Insights.** Your colour palette, how many good outfits you have for each kind of day, which pieces do the most work, which are hard to pair, and cost per wear.
- **Gaps.** The missing piece: common pieces you do not own, one at a time, each with the number of new outfits it would add. If you have nothing at all for some situation (business, say), it finds the shortest shopping list that gets you there.

### Claude's opinion, for free

**Ask Claude for free** on the Outfits and Gaps pages needs no key. Rack writes a question listing your pieces in words, you paste it into an ordinary Claude chat (a free account is enough, within its usage limits), and paste the reply back. Outfits shows Claude's picks with reasons. Gaps shows what Claude thinks of the wardrobe and which pieces are missing, each with Rack's own count of the looks it would add. The reply is checked before it is shown, and one that belongs to an older version of your wardrobe is turned away. The answer stays until you reload the page.

### Optional extras, with your own keys

Everything above runs in the browser with no key and no network calls from Rack. These extras are switched on only if you paste your own API key into **Settings**:

| Extra | Service | What is sent | Cost |
| --- | --- | --- | --- |
| Fill in a piece's name, type, fabric, formality and warmth from its photo | Claude (Anthropic) | that photo | about 2¢ a photo on Opus 5.6, well under 1¢ on Haiku 5.5 |
| Outfit ideas with a reason for each | Claude (Anthropic) | a text list of your pieces, no photos | about 3¢ a request for 30 pieces on Opus 5.6 |
| Redraw a photo as a flat, pressed, store-style picture | Gemini 2.5 Flash Image (Google) | that photo | 3.9¢ a picture |

Rack shows the estimated cost before a batch starts and the real cost when it ends. A redrawn picture can shift a colour or invent a detail, so the original photo is always kept and one tap restores it. Keys are stored only in the browser they were typed into and are left out of backup files; there is no server, so the page calls the services directly. That is fine for a key you own and have put a spending limit on, and wrong for a shared key, which is why the app never ships with one.

Without a key the same result is free by hand: the closet has a prompt to give any image-editing tool, and **Add clean pictures** takes all the results at once. Each one is matched to its piece by colour and outline, and you confirm the matches before anything is replaced.

Try it with the built-in sample wardrobe first: open the page and press **Try the sample wardrobe**.

## Run it

```
git clone https://github.com/jadalmajnouni/rack.git
cd rack
npm start        # serves the folder at http://localhost:8000
npm test         # 83 tests, Node 22.13 or newer, no dependencies
```

Any static file server works. The page uses ES modules, so it has to be served over http and not opened as a file.

## How it works

The app is plain JavaScript with no dependencies and no build step. Only the optional account service in `worker/` has build tools.

| File | Job |
|---|---|
| `js/segment.js` | Cuts the garment out of the photo and finds its colours |
| `js/color.js` | Colour maths in OKLab: distance, neutrals, names |
| `js/outfits.js` | Scores an outfit and generates the best ones |
| `js/insights.js` | Counts what the wardrobe can do and finds the gaps |
| `js/chat.js` | Writes the question for a Claude chat and checks the pasted reply |
| `js/inspo.js` | Compares the colours of pictures you like with the wardrobe |
| `js/pins.js` | Understands Pinterest links |
| `js/sync.js` | Keeps the browser and an account the same |
| `worker/` | The account service: a Cloudflare Worker and a D1 database |
| `js/assist.js` | The optional extras that use your own key |
| `js/store.js` | IndexedDB storage with an in-memory fallback |
| `js/app.js`, `js/photo.js` | The interface and the canvas work |

### Cutting a garment out of a photo

There is no machine-learning model. The photos this is built for are one piece laid on a floor or a bed, so the background touches every edge of the frame. The steps:

1. Take the median colour of the border pixels as the background colour.
2. Measure how much the border itself varies and widen the tolerance to match, so a floor with a lighting gradient still counts as one background.
3. Flood-fill inwards from the border. A pixel joins the background if it is close to the background colour, or a little further away but changing slowly from its neighbour. The second rule lets soft shadows through and stops at real edges.
4. Keep the largest remaining blob, plus anything at least a tenth of its size (the second shoe of a pair).

If less than 70% of the border agrees on a colour, or the result covers almost nothing or almost everything, the photo is kept whole and the app says so. It never guesses.

The garment's colours come from k-means clustering in OKLab over the pixels inside the mask, started from fixed points so the same photo always gives the same answer.

### Scoring an outfit

An outfit is a top, a bottom, and optionally shoes and one outer layer. Its score out of 100 is 45% colour, 30% formality, 25% weather.

- **Colour.** Pieces are split into neutrals and colours. Navy, khaki, brown and olive count as neutrals even though they are not grey, because that is how they are worn. All neutrals is safe, one colour against neutrals is best, and two colours are judged by the angle between their hues: close together or opposite is fine, in between clashes. Contrast between top and bottom adds points.
- **Formality.** Every piece has a level from 1 (sport) to 5 (formal). The score drops with distance from the occasion and with the spread between pieces.
- **Weather.** The temperature maps to how much warmth the upper body wants, on a curve. A top and its layer are added up and compared with that.

Every rule returns a sentence along with its number, which is what the app shows under each outfit.

### Accounts

Accounts are optional and stay hidden until `js/config.js` is filled in. The browser copy is always the one the app reads and writes. Each change is marked, sent to the Worker a moment later, and given a change number; other devices ask for everything after the last number they saw. If the same piece was changed on two devices, the one that syncs last wins. With accounts on, Rack works in one tab at a time. Rack keeps Google's ID number for a person and no name or email, and stores only a hash of each session token. An account holds up to 20 MB.

To run your own: create a Google web client ID with your site as an authorised JavaScript origin, set your site's address in `worker/cloudflare.config.ts`, then in `worker/` run `npm install`, `npx cf auth login`, `npx cf deploy` and `npx cf d1 migrations apply <database id>`. Put the Worker's address and the client ID in `js/config.js`. Everything is in D1 because Cloudflare's file storage (R2) needs a billing sign-up even for its free allowance.

### Finding gaps

The unit is a "look": a top and bottom pair that scores 78 or more in one of six test situations (casual, hot, cold, smart casual, smart casual in the cold, business), with whichever shoes and layer suit it best. Counting pairs keeps the numbers honest, since one good pair should not count twelve times for twelve shoe and jacket variations.

To rank what is missing, the app takes a list of about thirty common pieces, drops the ones you already own something like, adds each of the rest to your wardrobe in turn and counts the new looks. That is the "+29 looks" number. Only the outfits containing the new piece need scoring, so the whole search takes well under a second.

## Key decisions

- **No model for background removal.** A segmentation model would handle messy photos better, but it is a download of several megabytes on a phone. The flood fill is about 100 lines, runs in milliseconds and is good enough when the photo is taken the way the app asks.
- **OKLab, not RGB or HSL.** Distances in RGB do not match what the eye sees, and HSL hue is unstable for dark and pale colours. Clothes are mostly dark and pale colours.
- **Rules, not a trained ranker.** There is no dataset of "good outfits" I would trust, and rules can explain themselves. The cost is that the rules encode fairly conservative taste.
- **The device comes first.** A wardrobe is personal. IndexedDB holds the photos, and a backup file moves them between devices. An account is a choice, not a requirement.
- **Outside services are opt-in and never required.** The rule-based version is the product; the extras only save typing or improve a picture. Whatever a service returns is checked against the catalogue before it touches a piece, so a strange answer cannot corrupt the wardrobe.

## Limitations

- Pinterest boards are read through the public feed Pinterest publishes for each board: public boards only, the newest 25 pins, and Pinterest could switch it off. Colours are read from the whole picture, walls and skin included.
- Background removal needs a plain surface in a different colour from the piece. A white shirt on a white sheet is kept as a whole photo. It has been tested on generated test images and synthetic arrays, not yet on a large set of real photos.
- Tops, bottoms, outerwear and shoes only. Dresses and accessories are stored but not styled.
- One colour per piece is used for scoring, so patterns are treated as their main colour.
- The extras have been tested against stand-in services that return fixed answers, which checks the plumbing and not the quality of real results.
- Formality and warmth start from defaults for the garment type and are only as good as the corrections you make.

## Next

- A "should I buy this?" check: photograph something in a shop and see what it adds before paying.
- Shopping links for gaps from stores you choose.

## License

MIT
