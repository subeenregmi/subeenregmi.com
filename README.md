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
| `<` | a component from `app/components/blog/` |
| `[[` | a link to a post, a heading or an image |
| `![[` | an image, or drop or paste one. The text in the quotes is its caption: `![graph](/images/graph.png "The caption")` |
| `$` and `\` | math |
| `\cite{` | a reference: search by title, or paste a link, a DOI or a BibTeX entry |
| `[^1]` | a footnote. Write its text on a line of its own: `[^1]: The text` |

References are in `blogs/references.bib`, which is standard BibTeX. Edit it at <http://localhost:8001/references>, or select a reference under a post. Type `@` there for a book, a thesis, a report, software and other kinds.

For a new component, ask Claude Code for one.

The editor exists only in development. The build leaves it out.
