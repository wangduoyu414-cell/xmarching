# Local MOCK video

A generated four-second FFmpeg test pattern with a 440 Hz tone, not a performance recording. Served only by the non-production MOCK video adapter with a two-hour signed URL. Upload credentials and callbacks simulate provider processing; they do not ingest the selected source video. Production needs the selected VOD provider adapter and credentials.

Generated with imageio-ffmpeg 0.6.0's bundled FFmpeg: testsrc2 320x180 at 24 fps, libx264, AAC 48k, HLS segments of two seconds. No external copyrighted footage or runtime encoder dependency. If regenerated, retain index.m3u8 and segment-0.ts/segment-1.ts, or update the transport's explicit file allowlist.
