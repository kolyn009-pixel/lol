/* Ссылка-приглашение в группу (?group_id=…) ведёт на отдельную страницу записи в группу. */
if (new URLSearchParams(location.search).has('group_id')) {
  location.replace('/start/group.html' + location.search + location.hash);
}
