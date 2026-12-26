import { afterEach, expect, it } from "vitest";
import { pageOf } from "./leave-link";

const here = { href: "https://site.test/?a=1" };
/** Clicks the first element with an id "hit", or the link itself. */
function click(html: string, options: MouseEventInit = {}) {
  document.body.innerHTML = html;
  const target = document.querySelector("#hit") ?? document.querySelector("a") ?? document.body;
  let page: string | null = "never clicked";
  const see = (e: MouseEvent) => {
    page = pageOf(e, here);
    e.preventDefault();
  };
  window.addEventListener("click", see, { once: true, capture: true });
  target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, ...options }));
  return page;
}
const link = (href: string, more = "") => `<a href="${href}" ${more}><b id="hit">go</b></a>`;
afterEach(() => {
  document.body.innerHTML = "";
});

it("knows the page a link opens", () => {
  expect(click(link("https://site.test/work"))).toBe("/work");
  expect(click(link("https://site.test/notes/a?b=1#c"))).toBe("/notes/a?b=1#c");
});

it.each([
  ["no link", "<p id='hit'>text</p>", {}],
  ["an anchor on this page", link("https://site.test/#about"), {}],
  ["another site", link("https://github.com/x"), {}],
  ["mail", link("mailto:a@b.test"), {}],
  ["a file", link("https://site.test/resume.pdf"), {}],
  ["a download", link("https://site.test/work", "download"), {}],
  ["a new tab", link("https://site.test/work", "target='_blank'"), {}],
  ["a new tab by key", link("https://site.test/work"), { metaKey: true }],
  ["the middle button", link("https://site.test/work"), { button: 1 }],
])("leaves %s to the browser", (_, html, options) => {
  expect(click(html, options)).toBeNull();
});
