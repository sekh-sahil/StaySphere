const readHiddenInput = async (prompt, { input = process.stdin, output = process.stdout } = {}) => {
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Interactive terminal input is required.");
  }

  output.write(prompt);
  input.setEncoding("utf8");
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    let value = "";
    let finished = false;

    const finish = (error) => {
      if (finished) return;
      finished = true;
      input.setRawMode(false);
      input.pause();
      input.removeListener("data", onData);
      output.write("\n");
      if (error) return reject(error);
      return resolve(value);
    };

    const onData = (chunk) => {
      for (const character of chunk) {
        if (character === "\u0003") return finish(new Error("Input cancelled."));
        if (character === "\r" || character === "\n") return finish();
        if (character === "\u0008" || character === "\u007f") {
          value = value.slice(0, -1);
          continue;
        }
        if (character === "\u001b") continue;
        value += character;
      }
    };

    input.on("data", onData);
  });
};

module.exports = { readHiddenInput };
