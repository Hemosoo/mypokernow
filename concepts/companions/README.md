# Companion redesign prototypes

Three design families for the table companions, each a dog and a cat built on the
live skeleton (`src/puppy/model.ts`, `src/puppy/cat-model.ts`), so `applyPose` and
every trick drive them unchanged: **Origami** (`origami.ts`), **Automaton**
(`automaton.ts`) and **Woodcarved** (`wood.ts`). Not part of the build.

Render the pose strips (needs the repo's node_modules and Playwright):

    npx esbuild concepts/companions/viewer.ts --bundle --format=iife --outfile=concepts/companions/viewer.js --tsconfig-raw='{}'
    (cd concepts/companions && python3 -m http.server 8766 &)
    (cd concepts/companions && mkdir -p shots && node shoot.cjs origamiDog automatonCat woodDog)

`viewer.html?model=<key>` takes `only`, `w`, `h`, `elev`, `az`, `dist`, `look` and `coat`.
