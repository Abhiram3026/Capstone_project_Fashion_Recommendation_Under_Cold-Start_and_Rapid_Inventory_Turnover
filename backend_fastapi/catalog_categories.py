from typing import Optional


FRONTEND_CATEGORIES = (
    "Outerwear",
    "Dresses",
    "Tops",
    "Bottoms",
    "Footwear",
    "Accessories",
)

_OUTERWEAR_SUBCATEGORIES = {
    "jacket",
    "coat",
    "blazer",
    "tailored waistcoat",
    "outdoor waistcoat",
}
_DRESS_SUBCATEGORIES = {"dress", "jumpsuit/playsuit", "night gown"}
_TOP_SUBCATEGORIES = {
    "t-shirt",
    "sweater",
    "vest top",
    "hoodie",
    "top",
    "shirt",
    "bodysuit",
    "cardigan",
    "polo shirt",
    "blouse",
    "bikini top",
    "swimwear top",
    "bra",
    "kids underwear top",
}
_BOTTOM_SUBCATEGORIES = {
    "trousers",
    "shorts",
    "leggings/tights",
    "skirt",
    "outdoor trousers",
    "swimwear bottom",
    "underwear bottom",
    "long john",
    "pyjama bottom",
    "underwear tights",
}
_ACCESSORY_SUBCATEGORIES = {"socks", "umbrella"}


def frontend_category_for(category: Optional[str], sub_category: Optional[str]) -> Optional[str]:
    """Map source catalog taxonomy to one frontend tab without changing source values."""
    category_value = (category or "").strip().casefold()
    sub_category_value = (sub_category or "").strip().casefold()

    if category_value == "shoes":
        return "Footwear"
    if category_value == "accessories":
        return "Accessories"
    if category_value == "items" and sub_category_value in _ACCESSORY_SUBCATEGORIES:
        return "Accessories"
    if category_value == "socks & tights":
        return "Accessories"
    if category_value == "garment full body" and sub_category_value in _DRESS_SUBCATEGORIES:
        return "Dresses"
    if category_value == "nightwear" and sub_category_value == "night gown":
        return "Dresses"
    if category_value == "garment upper body":
        if sub_category_value in _OUTERWEAR_SUBCATEGORIES:
            return "Outerwear"
        if sub_category_value in _TOP_SUBCATEGORIES:
            return "Tops"
    if category_value in {"swimwear", "underwear"}:
        if sub_category_value in _TOP_SUBCATEGORIES:
            return "Tops"
        if sub_category_value in _BOTTOM_SUBCATEGORIES:
            return "Bottoms"
    if category_value == "garment lower body" and sub_category_value in _BOTTOM_SUBCATEGORIES:
        return "Bottoms"
    if category_value == "nightwear" and sub_category_value in _BOTTOM_SUBCATEGORIES:
        return "Bottoms"
    return None