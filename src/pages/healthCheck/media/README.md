# Quick guide media

The Health Check's Quick guide, with Tim's voice-over (65 seconds), put together on 29 Nov 2026 for the Health Check restyle (M7b version 52.2; the brief's Step 4) from the two finished silent pictures supplied on 27 Nov, with line 6 re-recorded. **The outside and the inside Health Check play the same pair** (the brief says both; the inside's own pair from M7's animation, `quick-guide-inside-*`, was removed):

- `quick-guide-desktop.mp4` (956 by 600) plays on laptops and tablets.
- `quick-guide-phone.mp4` (632 by 1056) plays on phones, chosen by the page's phone width (`PHONE_QUERY`).
- Each is the supplied H.264 picture at 30 frames a second, copied frame for frame (not re-encoded), with one mono AAC track at 48 kHz (96 kbit/s), its index first (faststart), at most 5 MB (3.36 MB and 4.34 MB). The voice ends at 65.000 seconds; the supplied pictures hold 1,951 frames, the last at 65.000 seconds, so the picture runs to 65.033 seconds.
- `quick-guide.en-GB.vtt` is the one captions file for both, as supplied on 27 Nov: Tim's ten lines, their times unchanged from the 15 Nov guide. The caption bar shows its lines as written. Line 6 reads "Then rate how much each one helps, one success factor at a time." (29.5 to 36.0 seconds).
- `quick-guide-desktop.jpg` and `quick-guide-phone.jpg` are each video's own first frame, shown as its poster while it loads.

Nothing here is downloaded until the guide is opened (Watch on the welcome, the play icon, or the offer row on Your teams): the video has no source and no poster before then, so the page stays fast on a slow connection. The build copies each file as it is into `dist/assets`; none is put inside the page's code.

## How they are made (29 Nov)

`node scripts/make-quick-guide.mjs` with `--only audio,mux,check` and `--pictures`: the voice is made as before, then laid onto the supplied pictures with ffmpeg (`/opt/homebrew/bin/ffmpeg`; give another with `--ffmpeg`, `--ffprobe`). macOS's `afconvert` and `sips` are used as before. Nothing is downloaded.

```
node scripts/make-quick-guide.mjs --only audio,mux,check \
  --voice ~/Downloads/clarity-quick-guide/health-check-quick-guide-voice-over-final.m4a \
  --line 6 --new-line ~/Downloads/clarity-voice/quick-guide-line-6-success-factor-matched.m4a \
  --align 0.2 --audio-bps 96000 \
  --pictures desktop=~/Downloads/clarity-phase-6a/health-check-restyle/quick-guide-desktop-silent.mp4,phone=~/Downloads/clarity-phase-6a/health-check-restyle/quick-guide-phone-silent.mp4 \
  --work <scratch folder>
```

1. **Voice** (`audio`): Tim's final 65-second voice-over still holds the old line 6 ("one critical success factor at a time"), so line 6's caption slot (29.5 to 36.0 seconds, from this folder's VTT) is silenced and his 14 Nov re-record (`quick-guide-line-6-success-factor-matched.m4a`) is laid in at 29.5 seconds. Its gain (+0.12 dB) makes its loudness (ITU-R BS.1770, measured in `scripts/quick-guide/audio.mjs`) the median of the other nine lines', -17.10 LUFS. Then `--align 0.2`: in the voice-over each line's first word came 0.43 to 1.21 seconds after its caption, and every line must start within 0.3 seconds of its caption, so each other line is moved earlier inside its own caption slot until its first sound (the first 10ms louder than -45 dBFS after 200ms quieter) is 0.2 seconds after its caption. Only the gated silence before a line is dropped (the script refuses to drop sound), nothing inside a line changes, and line 6 stays at 29.5 seconds (its first sound at +0.15 seconds).
2. **Pictures** (`mux`): for each size, the equivalent of

   ```
   ffmpeg -i quick-guide-desktop-silent.mp4 -i voice.wav -map 0:v:0 -map 1:a:0 \
     -c:v copy -bsf:v h264_metadata=sample_aspect_ratio=1/1 -aspect 956:600 \
     -c:a aac -b:a 96000 -ac 1 -ar 48000 -movflags +faststart quick-guide-desktop.mp4
   ffmpeg -i quick-guide-desktop.mp4 -frames:v 1 poster-desktop.png
   sips -s format jpeg -s formatOptions 82 poster-desktop.png --out quick-guide-desktop.jpg
   ```

   (the phone's the same, with `-aspect 632:1056`). The supplied files said their pixels weren't square (240:239 and 16412:16353, so a browser drew them 960 and 634 wide); the frames are drawn on square pixels, so only that label is set back to 1:1, in the stream's header and the file's. Every frame decodes exactly as the supplied file's (checked with ffmpeg's `framemd5`).
3. **Checks** (`check`): each file's size, its audio's length, where line 6 lies (a cross-correlation with the new line, to the sample), that the old line is gone, how closely the rest matches the track as made, every line's loudness, and every line's first sound against its caption (each within 0.3 seconds). It also prints each file's ffprobe line (65 seconds, one video and one audio stream).

Edit the captions by hand; the script never changes them. Then run `node tests/healthcheck/quick-guide.mjs all`.

The script's other steps (`frames`, `encode`) still draw the pictures from a mock-up's own animation in Playwright and join them with `scripts/quick-guide/encode.swift`, as the 15 Nov guide was made (`--mockup`, `--start`, `--player`, `--name`); they aren't used for this pair.

### The 29 Nov figures

| Line | Caption starts | First sound | After its caption | Loudness |
| --- | --- | --- | --- | --- |
| 1 | 0.0s | 0.200s | +0.200s | -15.71 LUFS |
| 2 | 5.5s | 5.700s | +0.200s | -18.95 LUFS |
| 3 | 13.0s | 13.200s | +0.200s | -17.09 LUFS |
| 4 | 19.0s | 19.200s | +0.200s | -16.84 LUFS |
| 5 | 23.5s | 23.700s | +0.200s | -17.40 LUFS |
| 6 (re-recorded) | 29.5s | 29.653s | +0.153s | -17.15 LUFS |
| 7 | 36.0s | 36.200s | +0.200s | -17.85 LUFS |
| 8 | 45.0s | 45.200s | +0.200s | -16.10 LUFS |
| 9 | 52.0s | 52.200s | +0.200s | -17.34 LUFS |
| 10 | 58.0s | 58.200s | +0.200s | -18.79 LUFS |

Read from the finished files' own audio. Line 6 matches the 15 Nov guide's line 6 (Tim's re-record) to 0.9975 at no offset, and the final voice-over's old line 6 to 0.04.
