export default {
  layout: "series.liquid",
  permalink: (data) => `/${data.page.fileSlug}/`,
  tags: "series",
  eleventyComputed: {
    // The admin saves the year as text.
    year: (data) => Number(data.year),
    // The cover is one of the series' photos; without one, the first photo.
    coverImage: (data) => data.cover || data.photos?.[0]?.image,
  },
};
