// The egg. New players start with one, and players with a first pinmon may
// hatch one once. The server keeps the choice.
const hatchery = q("#hatchery"),
  eggFile = q("#hatch-file");
let eggSure = false,
  eggOffered = false;
const canHatch = () =>
  !!account?.verified &&
  !!snapshot?.origin?.created &&
  !snapshot.origin.hatched;
function eggSummary() {
  if (!account?.verified) return "GitHub sign-in required";
  if (!snapshot?.origin) return "Checking…";
  if (isEgg()) return "Hatches after your first GitHub sync";
  if (!snapshot.origin.created) return "Arrives with your next GitHub sync";
  return snapshot.origin.hatched
    ? "Your pinmon has hatched"
    : "Hatch a new pinmon, once";
}
function openEgg() {
  if (canHatch()) return offerEgg();
  details(
    "Egg",
    !account?.verified
      ? "Sign in with GitHub to hatch a pinmon of your own. Its body comes from your GitHub ID and the date your account was created, so nobody else has it."
      : isEgg()
        ? "Your egg hatches when the first GitHub sync finishes."
        : snapshot?.origin?.hatched
          ? "Your pinmon came from this egg. Each player can hatch only one."
          : snapshot?.origin
            ? "Your egg arrives with the next GitHub sync, or when you sign in again."
            : "Pingit is still loading your pinmon. Try again in a moment.",
  );
}
// Asks first, and once more before hatching, since that cannot be undone.
function askEgg(sure) {
  eggSure = sure;
  q("#hatch-title").textContent = sure
    ? "Hatch it for good?"
    : "An egg for you";
  q("#hatch-text").textContent = sure
    ? "The new pinmon takes the place of this one in the menus, games and cards. You cannot switch back."
    : "Pinmons now come in many bodies: birds, fish, frogs, insects and more. Keep the one you have, or hatch a new one. Your XP, stage, badges and pet stay the same.";
  q("#hatch-keep").textContent = sure ? "Go back" : "Keep mine";
  q("#hatch-new").textContent = sure ? "Hatch it" : "Hatch the egg";
  q("#hatch-load").hidden = sure;
  q("#hatch-status").textContent = "";
  q("#hatch-keep").focus();
}
function offerEgg() {
  eggOffered = true;
  q("#hatch-mine").innerHTML = poseArt(currentStage);
  q("#hatch-egg").innerHTML = pinmonPicture.egg(eggGenes());
  hatchery.showModal();
  askEgg(false);
}
// Shown by itself only until the player answers, after any evolution.
function checkEgg() {
  if (eggOffered || !canHatch() || snapshot.origin.asked) return;
  if (snapshot.earned && canReveal()) offerEgg();
}
async function answerEgg(choice) {
  const buttons = hatchery.querySelectorAll("button");
  for (const button of buttons) button.disabled = true;
  let saved = false;
  try {
    const response = await fetch("/api/pinmon/hatch?choice=" + choice, {
      method: "POST",
      headers: { "X-Pingit-Profile": account.saveKey },
    });
    saved = response.ok;
  } catch {}
  for (const button of buttons) button.disabled = false;
  if (!saved) {
    q("#hatch-status").textContent = "That did not work. Try again.";
    q("#hatch-new").focus();
    return;
  }
  await loadSync();
  hatchery.close();
  if (choice === "hatch" && snapshot.origin?.hatched && canReveal())
    present(currentStage, currentStage, snapshot.earned, { egg: true });
}
q("#hatch-new").onclick = () => (eggSure ? answerEgg("hatch") : askEgg(true));
q("#hatch-keep").onclick = () =>
  eggSure
    ? askEgg(false)
    : snapshot.origin.asked
      ? hatchery.close()
      : answerEgg("keep");
// An egg from the Incubator says whose it is, and nothing more. Pingit draws
// the body from what it already knows, so a changed file has no use.
function eggProblem(text, { id, created }) {
  let egg = null;
  try {
    egg = JSON.parse(text);
  } catch {}
  if (!Number.isSafeInteger(egg?.id) || !Number.isSafeInteger(egg.created))
    return "This is not a Pingit egg.";
  if (egg.version !== 1) return "This egg needs a newer Pingit.";
  if (egg.id !== id)
    return "This egg belongs to another GitHub account. Find yours with your own username.";
  return egg.created === created
    ? ""
    : "This egg was changed. Download it again from the Incubator.";
}
q("#hatch-load").onclick = () => {
  // Browsers open the file picker only after a key, click or tap.
  if (navigator.userActivation && !navigator.userActivation.isActive) {
    q("#hatch-status").textContent =
      "Choosing a file needs a keyboard, mouse or touch. You can also hatch the egg without a file.";
    return;
  }
  eggFile.click();
};
eggFile.onchange = async () => {
  const [file] = eggFile.files;
  if (!file) return;
  // Choosing the same file again must count as a change.
  eggFile.value = "";
  const owner = account;
  let problem = "This is not a Pingit egg.";
  try {
    if (file.size < 1000)
      problem = eggProblem(await file.text(), snapshot.origin);
  } catch {}
  if (owner !== account || !hatchery.open || eggSure || !canHatch()) return;
  if (!problem) askEgg(true);
  q("#hatch-status").textContent = problem || "This egg is yours.";
};
hatchery.onclose = () => {
  if (active) q("section [aria-current=true]").focus({ preventScroll: true });
};
function hatchInput(x, y, confirm, back) {
  const buttons = [
    ...hatchery.querySelectorAll("button:enabled:not([hidden])"),
  ];
  const index = buttons.indexOf(document.activeElement);
  if (back) eggSure ? askEgg(false) : hatchery.close();
  else if (confirm) buttons[index]?.click();
  else if (x || y)
    buttons[(index + (x || y) + buttons.length) % buttons.length]?.focus();
}
hatchery.onkeydown = (e) => {
  if (!arrows[e.key]) return;
  e.preventDefault();
  hatchInput(...arrows[e.key]);
};
