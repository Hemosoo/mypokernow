# Companion redesign prototypes

Four design families for the table companions, each a dog and a cat built on the
live skeleton (`src/puppy/model.ts`, `src/puppy/cat-model.ts`), so `applyPose` and
every trick drive them unchanged: **Origami** (`origami.ts`), **Automaton**
(`automaton.ts`), **Woodcarved** (`wood.ts`) and **Sticker** (`toon.ts`: flat toon shading and a constant-width inverted-hull outline, after a kawaii clip-art reference). Not part of the build.

Render the pose strips (needs the repo's node_modules and Playwright):

    npx esbuild concepts/companions/viewer.ts --bundle --format=iife --outfile=concepts/companions/viewer.js --tsconfig-raw='{}'
    (cd concepts/companions && python3 -m http.server 8766 &)
    (cd concepts/companions && mkdir -p shots && node shoot.cjs origamiDog automatonCat woodDog)

`viewer.html?model=<key>` takes `only`, `w`, `h`, `elev`, `az`, `dist`, `look` and `coat`.
