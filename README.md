# Portfolio website

Source for my personal portfolio: **https://shehab6157-design.github.io**

Shehab Shibli, Network Engineering and Computer Security graduate, CCNA and AWS Certified Cloud Practitioner. The site presents the tools I build and test on real data: APIS for lateral movement detection, Hudward, my free anti-scam app in 27 languages (the updated version of my phishing detector), RightPart, digital work instructions for assembly lines, Core Defense, which cuts an attacker off when two independent sensors agree, the MCP Security Proxy for AI agents, my edge-to-cloud animal detection project, the bio-inspired solar screen, ScamShield, a personal AI assistant and S.O.S, which placed 3rd at NASA Space Apps, plus certifications and contact details.

## Design

My flagship project, APIS, defends a network the way a honeybee colony defends its hive, so the site is built inside one: a real-time 3D honeycomb of brushed gold and amber glass, lit like a product shot. Scrolling moves the camera over the comb, each project lights its own cell in its own color, and in the hero you can click any cell to launch an attack and watch the hive detect it, confirm it and seal it off. When you reach another project, the camera dives into its cell and that project's own 3D world opens out of the honeycomb, showing how it works: the MCP proxy's audit trail, the in-car night-vision unit spotting an animal and warning cars within 1 km, the solar screen's layers saving energy step by step, the S.O.S sweeper netting debris over Earth, and ScamShield and the AI assistant on one line of messages. Hudward's world, a message, a post and a call with the hoopoe flying from one to the next, plays in the intro film. RightPart and Core Defense have their own live sketches but no 3D worlds yet. On the page, all three keep the comb in view while you read them. The full design system is in [`MASTER.md`](MASTER.md).

## About this repo

- `index.html`: the page, with inline CSS and JavaScript (fonts come from Google Fonts).
- `hive.js` and its `c-*.js` chunks: the 3D honeycomb and the project worlds, built with [three.js](https://threejs.org) (MIT) and a small film pipeline (bloom, depth of field, tone mapping). They load after the page, the worlds only as you near them, and only on devices with a GPU; everyone else sees `hive-*.webp` and `world-*.webp`, still renders of the same scenes.
- `tex-earth-*.webp`: Earth imagery for the S.O.S world, from NASA's Blue Marble (public domain), as packaged in the three.js examples.
- `intro.js` and `intro.mp3`: the 50-second intro film, rendered live in the same hive and the project worlds, and its soundtrack, "Hybrid Epic Hollywood Trailer" by BFCMUSIC, from [Pixabay](https://pixabay.com/music/main-title-hybrid-epic-hollywood-trailer-247114/) under the Pixabay Content License, cut to the film, with the film's own synthesized sound effects mixed in. Loaded only when the film plays; press **Play intro** in the navigation to watch it again.
- `smooth-jazz.mp3`: quiet background music to read by, "Daytime Smooth Jazz (2025) 2" by SenorMusica81, from [Pixabay](https://pixabay.com/music/smooth-jazz-daytime-smooth-jazz-2025-2-458721/) under the Pixabay Content License (Pixabay marks it as AI-generated), softened a touch and leveled quiet. It starts after the intro film if the film played with its sound on, and a short notice points to the music button in the navigation, which starts or stops it at any time; the choice is remembered. It loops, and rests while the tab is hidden.
- `hudward-icon.webp`: Hudward's app icon, for its title in the intro film and the app screens in its 3D world.
- `og.jpg`: the 1200 by 630 preview image shown when the link is shared.
- **The project websites.** Every project has its own address, so a search can lead straight to it: [`core-defense/`](https://shehab6157-design.github.io/core-defense/), [`mcp-security-proxy/`](https://shehab6157-design.github.io/mcp-security-proxy/), [`on-road-animal-detection-system/`](https://shehab6157-design.github.io/on-road-animal-detection-system/), [`sos-sustainable-orbit-sweeper/`](https://shehab6157-design.github.io/sos-sustainable-orbit-sweeper/), [`scam-checking-messenger/`](https://shehab6157-design.github.io/scam-checking-messenger/), [`personal-ai-assistant/`](https://shehab6157-design.github.io/personal-ai-assistant/) and [`rightpart-work-instructions/`](https://shehab6157-design.github.io/rightpart-work-instructions/). Each is one HTML file with its text in the page, a working demo and its own colour; they share `project.css`. The demos follow the real code of each project. [APIS](https://shehab6157-design.github.io/apis-lateral-movement-detector/) and the [solar screen](https://shehab6157-design.github.io/bio-inspired-solar-screen/) have their websites in their own repos.
- `copyright/`: what people may do with my work, the license of each project and how to ask. Every website links to it at the bottom.
- `og/`: the preview image of each project website. `rightpart-console.webp` and `rightpart-check.webp` are pictures of the RightPart app for its website.
- `robots.txt`, `sitemap.xml`, `favicon-32.png`, `apple-touch-icon.png`: search and icon files. `sitemap.xml` lists every website above for Google; add a line there when a new one goes live.
- `google3e54a755c004345b.html`: shows Google Search Console that the site is mine. Keep it, or Google stops showing its reports.
- `Shehab_Shibli_CV.pdf`: the CV behind the Download CV buttons.
- `shehab-shibli.webp`: the About portrait. `shehab-shibli.jpg` is the same photo for search-engine data.
- `404.html`: the "This cell is empty" page GitHub Pages shows for missing URLs.
- `MASTER.md`: design system and motion rules.
- `rightpart/`: **RightPart**, a separate app at [/rightpart/](https://shehab6157-design.github.io/rightpart/): digital assembly instructions that know every code a part goes by, show each step in 3D, stop the wrong bin at the bench and check the BOM against the instructions. Demo data only (a fictional device). Its own README explains it: [`rightpart/README.md`](rightpart/README.md).
- Every animation runs live in the browser (WebGL for the hive, Canvas 2D for the project sketches), only while it is on screen, and stops when the tab is hidden. Visitors with "reduce motion" turned on (or who press the pause button) see still frames instead.
- Hosted with GitHub Pages straight from the `main` branch. To run it locally, serve the folder with any static server (for example `python3 -m http.server`) and open it in a browser.

## Links

- GitHub profile: https://github.com/shehab6157-design
- LinkedIn: https://www.linkedin.com/in/shehab-shibli

## License

Copyright (c) 2026-2027 Shehab Shibli. All rights reserved. You may read the code and use the websites and the RightPart demo. Copying the code, text, pictures or design into other work, and using them in a product, a service or a company, need my written permission. See [`LICENSE`](LICENSE) and the [rules in plain words](https://shehab6157-design.github.io/copyright/). Parts made by others keep their own licenses.
