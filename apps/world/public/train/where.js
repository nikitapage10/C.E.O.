// On a computer the Gym lives in the Desk, with its menus. The page alone is for a phone, a guest's link and the Home Screen icon
(function () {
  var alone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  if (window.top === window && !alone && !location.hash && !location.search && matchMedia('(min-width:761px) and (pointer:fine)').matches) location.replace('/haven/gym');
})();
