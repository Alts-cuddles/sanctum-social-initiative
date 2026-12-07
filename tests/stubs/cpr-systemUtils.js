export default class SystemUtils {
  static Localize(key) {
    return key;
  }

  // Matches CPR 0.92.4 SystemUtils.slugify for names like "Charismatic Impact".
  static slugify(name) {
    const slug = name;
    const initialSplit = slug.split(" ").join("");
    const orCaseSplit = initialSplit.split("/").join("Or");
    const parenCaseSplit = initialSplit.split("(").join("").split(")").join("");
    const andCaseSplit = initialSplit
      .split("/")
      .join("And")
      .split("&")
      .join("And");
    if (
      slug === "Conceal/Reveal Object" ||
      slug === "Paint/Draw/Sculpt" ||
      slug === "Resist Torture/Drugs"
    ) {
      return orCaseSplit.charAt(0).toLowerCase() + orCaseSplit.slice(1);
    }
    if (slug === "Language (Streetslang)") {
      return parenCaseSplit.charAt(0).toLowerCase() + parenCaseSplit.slice(1);
    }
    return andCaseSplit.charAt(0).toLowerCase() + andCaseSplit.slice(1);
  }
}
