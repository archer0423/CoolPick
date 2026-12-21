// The app's Text: nsh's, with the interface font applied and the app's
// language spoken. Every screen imports this one, so the settings' font and
// the language reach all text at once.

import { Text as NshText } from "nsh";
import type { StyleProp, TextProps, TextStyle } from "nsh";
import { tr } from "./i18n";
import { fontFamily } from "./library-state";

/** The text's style with the interface font over it: the font comes after
 * the text's own style, so it wins over a font the text asked for; with no
 * font set, the text's own style is passed through untouched.
 *
 * The font is read here, where the style is made: nsh tracks the signals a
 * JSX expression reads, and re-runs that expression when one of them
 * changes. A signal read in a component's body is read once, when the
 * component is made, so a font read there would stay the font of that
 * moment: the text would take the new font only when the screen was made
 * again. Here the expression is re-run, so a change of the setting reaches
 * the text at once. */
function fontOver(style: StyleProp<TextStyle>): StyleProp<TextStyle> {
	const family = fontFamily();
	return family ? [style, { fontFamily: family }] : style;
}

/** The children with their text translated: a plain string and every string
 * of a list, where the screens mix text with other nodes. What the language
 * has no English for shows its source, and so does text that is not words
 * at all: a color, a number. */
function spoken(children: TextProps["children"]): TextProps["children"] {
	if (typeof children === "string") return tr(children);
	if (Array.isArray(children)) {
		return children.map((child) =>
			typeof child === "string" ? tr(child) : child,
		);
	}
	return children;
}

/** The app's text: nsh's, with the interface font's family over its own
 * style and the language's words in place of the screens'. */
export function Text(props: TextProps) {
	return (
		<NshText {...props} style={fontOver(props.style)}>
			{spoken(props.children)}
		</NshText>
	);
}

/** The interface font's style over `style`: empty with no font set, so a
 * component's own style is passed through untouched. For the components
 * whose text is theirs (an input's, a select's rows), which the shared
 * Text does not reach. */
export function fontStyle(style: object = {}) {
	const family = fontFamily();
	return family ? { ...style, fontFamily: family } : style;
}
