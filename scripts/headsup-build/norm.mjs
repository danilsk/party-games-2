export const norm = (w) => w.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/^(the|a|an|el|la|los|las|un|una) /, '')
