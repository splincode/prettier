import { format, parse } from "../../../config/format-test/run-prettier.js";

runFormatTest(import.meta, ["angular"]);
runFormatTest(import.meta, ["angular"], {
  htmlWhitespaceSensitivity: "strict",
});
runFormatTest(import.meta, ["angular"], { printWidth: 40 });

const interpolation =
  '{{ label | i18n: "A long fallback label for the translation" | async }}';

describe.each(["css", "strict"])(
  "htmlWhitespaceSensitivity: %s",
  (htmlWhitespaceSensitivity) => {
    test.each([
      [interpolation, true],
      [`#${interpolation}`, true],
      [`${interpolation}:`, true],
      [`(${interpolation})`, true],
      [`#\u00A0${interpolation}`, true],
      [`#&nbsp;${interpolation}`, true],
      [`# ${interpolation}`, false],
      [`#\t${interpolation}`, false],
      [`#\n${interpolation}`, false],
      [`${interpolation} :`, false],
      [`(${interpolation} )`, false],
      [`prefix text${interpolation}`, false],
      [`${interpolation}: per month`, false],
      [`${interpolation}{{ value }}`, false],
      [`#${interpolation}-{{ value }}`, false],
      [`#${interpolation}<!-- comment -->`, false],
    ])("hugging %j", async (content, shouldHug) => {
      const input = `<span>${content}</span>`;
      const options = {
        parser: "angular",
        printWidth: 40,
        htmlWhitespaceSensitivity,
      };
      const { output } = await format(input, options);

      expect(output.startsWith("<span>")).toBe(shouldHug);
      expect(await parse(output, options)).toStrictEqual(
        await parse(input, options),
      );
      expect((await format(output, options)).output).toBe(output);
    });
  },
);
