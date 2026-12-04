// Document hors écran : seul moyen pour le service worker d'écrire dans le presse-papier
// sans passer par la page (qui pourrait lire le titre d'un document privé).
chrome.runtime.onMessage.addListener((message, sender) => {
  if (sender.id !== chrome.runtime.id || !message || message.type !== 'dlt:clipboard') return false;
  const area = document.getElementById('clip');
  area.value = String(message.text);
  area.select();
  document.execCommand('copy');
  area.value = '';
  return false;
});
