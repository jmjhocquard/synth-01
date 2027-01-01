/** Whatever scrolls in this layout: the page, the view, or a part of it. */
export const toTop = () => { scrollTo(0, 0); for (const el of document.querySelectorAll('#main, #main .sequence, #main .stage-work')) el.scrollTo(0, 0) }
