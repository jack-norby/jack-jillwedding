/* ---------------------------------------------------------------
   RSVP lookup.

   Uses the SAME Google Apps Script URL as the registry. If you ever
   redeploy and the URL changes, update it here and in registry.js.

   A lookup needs a full first and last name. The guest list cannot
   be browsed by typing a surname or the first few letters of one,
   and a household's saved answers only come back to someone who
   knows the email address that household replied with.
   --------------------------------------------------------------- */

var RSVP_API = 'https://script.google.com/macros/s/AKfycbyWycybuWzeJcI4qHDTA_q6ti5lpYczHswZC6DSnmbvrK0XEkorj_2Y4WVUS6ZFB5P-/exec';

document.addEventListener('DOMContentLoaded', function () {
  var findForm = document.getElementById('rsvp-find');
  if (!findForm) return;

  var nameInput  = document.getElementById('rsvp-name');
  var findMsg    = document.getElementById('rsvp-find-msg');
  var chooseStep = document.getElementById('rsvp-choose');
  var choicesBox = document.getElementById('rsvp-choices');
  var rsvpForm   = document.getElementById('rsvp-form');
  var householdEl= document.getElementById('rsvp-household');
  var peopleBox  = document.getElementById('rsvp-people');
  var emailInput = document.getElementById('rsvp-email');
  var noteInput  = document.getElementById('rsvp-note');
  var formMsg    = document.getElementById('rsvp-form-msg');
  var doneStep   = document.getElementById('rsvp-done');
  var doneMsg    = document.getElementById('rsvp-done-msg');

  var prevBox    = document.getElementById('rsvp-prev');
  var prevEmail  = document.getElementById('rsvp-prev-email');
  var prevLoad   = document.getElementById('rsvp-prev-load');
  var prevMsg    = document.getElementById('rsvp-prev-msg');

  var current = null;
  var wasUpdate = false;
  var submitBtn = rsvpForm.querySelector('.btn-primary');

  function show(step) {
    [findForm, chooseStep, rsvpForm, doneStep].forEach(function (el) {
      el.hidden = (el !== step);
    });
  }

  function restart() {
    current = null;
    findMsg.textContent = '';
    formMsg.textContent = '';
    prevMsg.textContent = '';
    nameInput.value = '';
    emailInput.value = '';
    noteInput.value = '';
    prevEmail.value = '';
    prevBox.hidden = true;
    wasUpdate = false;
    // The submit button is disabled while a reply is sending and only
    // re-enabled if the send fails, so clear it here too. Otherwise the
    // next household gets a dead button after a successful submission.
    submitBtn.disabled = false;
    submitBtn.textContent = 'Send our RSVP';
    show(findForm);
    nameInput.focus();
  }

  document.querySelectorAll('[data-restart]').forEach(function (b) {
    b.addEventListener('click', restart);
  });

  // ---- Step 1: look up the household ----
  findForm.addEventListener('submit', function (e) {
    e.preventDefault();
    var q = nameInput.value.trim();

    // Both names are required. One word never matches anything, so say
    // that here rather than sending a lookup that cannot succeed.
    if (q.split(/\s+/).filter(Boolean).length < 2) {
      findMsg.textContent = 'Please type your first and last name, the way it appears on your invitation.';
      return;
    }

    findMsg.textContent = 'Looking…';

    fetch(RSVP_API + '?action=lookup&name=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var matches = (data && data.matches) || [];

        if (!matches.length) {
          findMsg.textContent = 'We couldn’t find that name. Try the first and last name exactly as they appear on your invitation, or text us and we’ll help.';
          return;
        }
        if (matches.length === 1) {
          openHousehold(matches[0]);
          return;
        }

        choicesBox.innerHTML = '';
        matches.forEach(function (m) {
          var b = document.createElement('button');
          b.type = 'button';
          b.className = 'btn-choice';
          b.textContent = m.household;
          b.addEventListener('click', function () { openHousehold(m); });
          choicesBox.appendChild(b);
        });
        findMsg.textContent = '';
        show(chooseStep);
      })
      .catch(function () {
        findMsg.textContent = 'Something went wrong on our end. Please text us and we’ll add your RSVP.';
      });
  });

  // ---- Step 2: show that household's people ----
  function openHousehold(match) {
    current = match;
    peopleBox.innerHTML = '';
    match.members.forEach(function (name, i) {
      // A member listed as "Guest" is a plus-one, so ask who they are bringing.
      var isGuest = /^guest\b/i.test(String(name).trim());

      var row = document.createElement('div');
      row.className = 'person';
      row.innerHTML =
        '<span class="person-name"></span>' +
        '<span class="person-choice">' +
          '<label><input type="radio" name="p' + i + '" value="yes" required> Joyfully accepts</label>' +
          '<label><input type="radio" name="p' + i + '" value="no"> Regretfully declines</label>' +
        '</span>' +
        (isGuest
          ? '<span class="person-guest" hidden>' +
              '<label class="field-label" for="guest' + i + '">Their name</label>' +
              '<input class="field" type="text" id="guest' + i + '" autocomplete="off"' +
              ' placeholder="Who are you bringing?">' +
            '</span>'
          : '');
      row.querySelector('.person-name').textContent = name;
      row.setAttribute('data-name', name);

      if (isGuest) {
        row.setAttribute('data-guest', '1');
        var box = row.querySelector('.person-guest');
        row.querySelectorAll('input[type="radio"]').forEach(function (radio) {
          radio.addEventListener('change', function () {
            box.hidden = radio.value !== 'yes';
            if (!box.hidden) box.querySelector('input').focus();
          });
        });
      }

      peopleBox.appendChild(row);
    });

    formMsg.textContent = '';
    prevMsg.textContent = '';
    prevEmail.value = '';
    emailInput.value = '';
    noteInput.value = '';

    // The sheet may already hold a reply for this household, but the
    // answers are not sent to the browser with the lookup. Knowing a
    // family's names is not enough to see what they said, so offer to
    // load it for whoever knows the email they replied with.
    var hasPrev = !!(match && match.hasPrevious);
    prevBox.hidden = !hasPrev;

    householdEl.textContent = hasPrev
      ? 'Welcome back. We already have a reply for your household.'
      : 'Welcome. Please let us know who can make it.';

    submitBtn.textContent = hasPrev ? 'Update our RSVP' : 'Send our RSVP';
    wasUpdate = hasPrev;

    show(rsvpForm);
  }

  // ---- Step 2b: load this household's own saved answers ----
  function applyPrevious(prev) {
    var rows = peopleBox.querySelectorAll('.person');

    prev.people.forEach(function (saved, i) {
      var row = rows[i];
      if (!row) return;

      var radio = row.querySelector('input[value="' + (saved.attending ? 'yes' : 'no') + '"]');
      if (radio) {
        radio.checked = true;
        radio.dispatchEvent(new Event('change', { bubbles: true }));
      }

      // A plus-one was saved as "Guest: Their Name"; put the name back.
      if (row.getAttribute('data-guest')) {
        var m = /^guest:\s*(.+)$/i.exec(String(saved.name || ''));
        var box = row.querySelector('.person-guest input');
        if (m && box) box.value = m[1];
      }
    });

    if (prev.email) emailInput.value = prev.email;
    if (prev.note)  noteInput.value  = prev.note;
  }

  prevLoad.addEventListener('click', function () {
    if (!current) return;

    var addr = prevEmail.value.trim();
    if (!addr) {
      prevMsg.textContent = 'Please type the email address you replied with.';
      return;
    }

    prevMsg.textContent = 'Checking…';

    fetch(RSVP_API +
          '?action=reply&household=' + encodeURIComponent(current.household) +
          '&email=' + encodeURIComponent(addr))
      .then(function (r) { return r.json(); })
      .then(function (data) {
        var prev = (data && data.previous) || null;
        var count = peopleBox.querySelectorAll('.person').length;

        if (!prev || !prev.people || prev.people.length !== count) {
          prevMsg.textContent = 'That isn’t the email we have for your household. You can fill the form in again instead and we’ll replace your old reply.';
          return;
        }

        applyPrevious(prev);
        prevMsg.textContent = 'Here is your reply. Change anything you need to and send it again.';
      })
      .catch(function () {
        prevMsg.textContent = 'We couldn’t load it. Please fill the form in again instead and we’ll replace your old reply.';
      });
  });

  // ---- Step 3: submit ----
  rsvpForm.addEventListener('submit', function (e) {
    e.preventDefault();
    if (!current) return;

    var people = [];
    var missing = false;
    var needGuestName = false;
    peopleBox.querySelectorAll('.person').forEach(function (row) {
      var picked = row.querySelector('input:checked');
      if (!picked) { missing = true; return; }

      var label = row.getAttribute('data-name');
      if (row.getAttribute('data-guest') && picked.value === 'yes') {
        var typed = row.querySelector('.person-guest input').value.trim();
        if (!typed) { needGuestName = true; return; }
        label = 'Guest: ' + typed;
      }

      people.push({ name: label, attending: picked.value === 'yes' });
    });

    if (missing) {
      formMsg.textContent = 'Please choose for everyone in your party.';
      return;
    }

    if (needGuestName) {
      formMsg.textContent = 'Please tell us the name of the guest you are bringing.';
      return;
    }

    var btn = rsvpForm.querySelector('.btn-primary');
    btn.disabled = true;
    btn.textContent = 'Sending…';
    formMsg.textContent = '';

    var url = RSVP_API +
      '?action=rsvp' +
      '&household=' + encodeURIComponent(current.household) +
      '&people='    + encodeURIComponent(JSON.stringify(people)) +
      '&email='     + encodeURIComponent(emailInput.value.trim()) +
      '&note='      + encodeURIComponent(noteInput.value.trim());

    fetch(url)
      .then(function (r) { return r.json(); })
      .then(function (data) {
        if (!data || !data.ok) throw new Error('save failed');
        var going = people.filter(function (p) { return p.attending; }).length;
        var changed = wasUpdate ? 'We have updated your reply. ' : '';
        doneMsg.textContent = going
          ? changed + 'We have you down for ' + going + (going === 1 ? ' guest' : ' guests') + '. We can’t wait to celebrate with you.'
          : changed + 'We’re sorry you can’t make it, but thank you for letting us know. You’ll be missed.';
        show(doneStep);
      })
      .catch(function () {
        btn.disabled = false;
        btn.textContent = wasUpdate ? 'Update our RSVP' : 'Send our RSVP';
        formMsg.textContent = 'That didn’t save. Please try again, or text us and we’ll take care of it.';
      });
  });
});
