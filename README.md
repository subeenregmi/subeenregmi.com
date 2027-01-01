# [subeenregmi.com](https://www.subeenregmi.com)

<img width="1104" height="610" alt="image" src="https://github.com/user-attachments/assets/78a64042-ba0e-4088-84df-411eb8e4d83b" />

## Deployment

Development
```sh
make up
```

Production
```sh
make deploy
```

## Writing a post

1. Run `make up` and open <http://localhost:8001/blogs>.
2. Select **+ new post**, or select a post to change it. The editor works on the real file in `blogs/` and saves as you type.
3. Commit the changed files and open a pull request. The post is live when the pull request merges.

| Type | To add |
| --- | --- |
| `<` | a component from `app/components/blog/`, or an HTML tag. Type a new name, such as `<WaveChart`, to make a component |
| `[[` | a link to a post, a heading or an image |
| `![[` | an image, or drop or paste one. The text in the quotes is its caption: `![graph](/images/graph.png "The caption")` |
| `$` and `\` | math |
| `\cite{` | a reference: search by title, or paste a link, a DOI or a BibTeX entry |
| `[^1]` | a footnote. Write its text on a line of its own: `[^1]: The text` |

Each post has its own references, in a standard BibTeX file next to it: `blogs/my-post.bib` for `blogs/my-post.mdx`. Select **refs** in the editor to edit it, or select a reference under the post. Type `@` there for a book, a thesis, a report, software and other kinds.

Every page of a post has the same header. **blog** and **refs** open the post and its references, and **edit**, **code** and **view** show the post in three ways. Its title, date and eye work on each page.

Select **code** to see and change the whole file, with its metadata. A post with a mistake, such as a name that does not exist, is not saved, and the editor shows the line. An `export` in a post is folded to one line. Select its arrow to open it.

Point at a component and select **`</>`** to write its code under the live result. React, types, HTML and Tailwind classes have suggestions, errors and hover text there. A doc comment (`/** ... */`) on the component or on a prop shows in the post editor too. The code behaves as in VS Code: <kbd>Cmd</kbd> <kbd>S</kbd> fixes and formats it with Biome, <kbd>Cmd</kbd> <kbd>.</kbd> shows fixes, <kbd>F2</kbd> renames, and <kbd>F12</kbd> goes to a definition. Type `/` in a string to pick a file from `public/`.

The editor has Vim keys, with the system clipboard, sneak (`s`), surround (`ys`, `cs`, `ds`) and folds (`za`). `gd`, `K`, `]d`, `[d` and the space keys `ca`, `cr`, `cf` and `cd` do the same as in VS Code. To turn Vim off, run `localStorage.setItem("editor-keys", "plain")` in the console of the browser. Claude Code can also make a component for you.

Select the eye, in the editor or in the list, to hide a post. A hidden post stays in the repository, which is public, but the build leaves it out of the site.

The editor exists only in development. The build leaves it out.
