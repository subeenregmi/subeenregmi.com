---
name: blog-component
description: Build a React component for a blog post in this repo, such as a three.js model, a chart, an animation or an interactive demo. Use when the user asks for a visual or a component for a post.
---

The user writes posts in the editor at `/editor` and places components in them as MDX tags. You make the component and hand over its tag. The user places the tag, because the open editor owns the text of the post.

## 1. Create the folder

Write `app/components/blog/<name>/index.tsx` with one default export. `app/components/blog/` is the **registry**: the folder name is the entry, and there is no list to update.

- The folder is camelCase and the tag is the same name with a capital first letter: `transformerModel` is `<TransformerModel />`.
- Keep helpers, models and textures in the same folder. Import site code with `@/`.
- To change a component that posts already use, edit it in place and check each post in `blogs/` that uses its tag.
- The user can have the same file open in the post editor. Tell them when you change it, so that they close the code and open it again.

## 2. Write the component

- **Every prop has a default.** `<TransformerModel />` on its own renders a good result. Give a prop to each value that the user may want to tune in the post, such as `layers` or `heads`.
- **The component and each prop have a doc comment**, `/** ... */`, above the function and above each field of the props interface. The editor shows these texts in its suggestions and on hover, so say what the reader sees and give the unit or the range of a number.
- **It renders on the server.** The build prerenders each post in Node. Use `window`, `document` and WebGL inside an effect, and release them in its cleanup: the animation loop, the renderer, the observers and the canvas.
- **Round computed numbers in styles**, such as `toFixed(2)`. Node and the browser differ in the last digits, and React then reports a hydration error.
- **It fits the post.** The column is 280 to 704 px wide. Fill the width and set a fixed height, so the text below stays in place while the component loads.
- **It follows both themes.** Use the colour names in `app/app.css`: classes such as `text-ink` and `bg-sblue`, or the CSS variable `--color-sblue` for a canvas. The theme is `data-theme` on `<html>`, and it can change while the post is open.
- **It respects `prefers-reduced-motion`.** Canvas animation needs its own check.

## 3. Add packages, if it needs any

Run `npm install <package>`, and put only its types in `devDependencies`, because the server imports the package at run time. The dev container has its own `node_modules`, so then run `make build` and `make up`. This restarts the user's local site: tell them first.

## 4. Check it

Done when all of these are true:

- `npm run typecheck` passes.
- The component renders in the dark and the light theme, with no console error. Use a post of your own at `http://localhost:8001/editor` for this and delete it after.

Then give the user the tag with its props, and one line on what each prop does.
