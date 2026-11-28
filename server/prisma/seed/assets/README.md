# Development demo assets

The original design-preview fixtures below are exclusively for `SEED_DEMO=true` in development/test. Source: the user-provided five-page design PDF `网站页面展示图.pdf`, verified visually on 2026-11-01. They are not production-authorized brand/person assets.

- Page 1: stage and three training-base photos.
- Page 2: five featured-expert sample photos.
- Page 3: home hero and three news images.
- Page 4: six product images.
- Page 5: design's example customer-service QR graphic; its destination is not validated and it is not a production contact channel.
- `avatar.png`: neutral code-drawn placeholder for directory entries without a source photograph.
- `partner-*.png`: gray development wordmark placeholders following the design labels.

Product names/prices and people labels follow the design. Expert city coordinates, detailed article bodies, schedules, inventory and user identities are explicit test fixtures, not factual biographies or live business data. Replace these assets and records before launch.

## Daytime illustration fixtures (FR-12, 2026-11-28)

`daytime-{x-field,practice-hall,awards,parade,poster-field}.webp` are unchanged copies of the user-approved illustrations in `apps/web/public/art/scenes/`, supplied through `marching-band-assets.zip` and accepted in the Claude session on 2026-11-27. The backend keeps its own copies so its seed does not depend on uncommitted frontend files or a frontend build.

These replace demo banner/article/base/product images. Product illustrations are visual placeholders, not photographs of the described merchandise. Original files and source-backed event/expert/base photographs are retained. Reseeding upgrades only a known record still referencing its own original fixture image; it preserves editorial replacements, even when the replacement was another old demo image. See `../demo-daytime.ts`.

## Source-backed catalogue

`jinbao-cover.jpg`, `gallery-1.jpg` through `gallery-4.jpg`, and `liu-xinbo.jpg` come from the supplied event and expert material. The event rules are transcribed in `../jinbao-2026.json`. `base-entrance.jpg`, `base-hall.jpg`, and `base-classroom.jpg` are the same client-supplied base photos used on the education page. `alliance-wechat.jpg` is the supplied 企业客服微信.jpg, independently decoded as a QR for work.weixin.qq.com. The four platform account names come from 网站基础文案内容.docx. No platform URL or platform-specific QR was supplied.
