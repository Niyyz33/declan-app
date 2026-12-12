// Aston's helper logic: pricing, message wording and meetup time suggestions. Pure functions, no screen code, so it can be tested.
// The wording is Ethan's own (from his real chats). Nothing here holds a price: the numbers come from the database.
(function (root) {
  var STEP_CENTS = 2000; // each storage size up adds $20

  // ---- price ----
  // model: { storage_gb: [..], max_cents, step_cents }, picked: { storage, faults: [cents] }
  function price(model, storage, deductionCents) {
    if (!model || model.max_cents == null) return null;
    var idx = Math.max(0, (model.storage_gb || []).indexOf(Number(storage)));
    var max = model.max_cents + idx * (model.step_cents || STEP_CENTS);
    (deductionCents || []).forEach(function (c) { max -= c; });
    max = Math.max(0, Math.round(max / 100)); // whole dollars
    var low = Math.max(0, Math.floor((max - 50) / 10) * 10), high = Math.max(Math.ceil((max + 10) / 10) * 10, low);
    return { max: max, low: low, high: high };
  }

  function joinFaults(list) {
    var l = list.map(function (s) { return String(s).toLowerCase(); });
    if (l.length <= 1) return l.join('');
    return l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1];
  }
  // friendly wording for the fault names in the price table
  var FAULT_WORDS = { badBattery: 'battery', brokenScreen: 'broken screen', brokenBack: 'broken back', badHousing: 'housing', badMidFrame: 'frame', badChargingPort: 'charging port', noFaceID: 'Face ID', loudSpeakerIssue: 'speaker', rearCameraBroken: 'rear camera', frontCameraBroken: 'front camera', perLensSmashed: 'smashed camera lens', boardIssue: 'board issue', smallParts: 'small parts' };
  function faultWords(keys) { return keys.map(function (k) { return FAULT_WORDS[k] || k; }); }

  // ---- the quote messages: the same three tones as Ethan's app (Price Calculator) ----
  var TONES = ['Friendly', 'Direct', 'Professional'];
  // names as the app words them: lower case, joined with commas; the lens line reads the way a seller would say it
  function faultNames(names) { return (names || []).map(function (n) { return /per lens smashed/i.test(n) ? 'smashed camera lens' : String(n).toLowerCase(); }); }
  function quoteMessage(tone, p, names) {
    var range = '$' + p.low + '-$' + p.high, f = faultNames(names), cond = f.length ? 'taking into account the ' + f.join(', ') : 'if the rest is in good condition';
    if (tone === 'Direct') return 'Hey, we usually pay ' + range + ' for that model ' + cond + ', would that work for you?';
    if (tone === 'Professional') return 'Hi, based on the model and current pricing, we would usually be around ' + range + ', provided ' + (f.length ? cond : 'the rest of the phone is in good condition') + '. Would that work for you?';
    return 'Hey mate, we\u2019d usually be around ' + range + ' for that model ' + cond + '. Would that work for you?';
  }

  // the seller says what they want: accept if it is within the most we can say, otherwise offer the most
  function counter(p, asked) {
    asked = Math.round(Number(asked));
    if (!p || !asked || asked <= 0) return null;
    if (asked <= p.max) return { within: true, price: asked, text: 'No worries at all im happy to do $' + asked + ' cash today if that works for you. let me know and can get you paid today' };
    return { within: false, price: p.max, text: 'no worries unfortunately those models aren’t worth that price anymore with the new release of the 18 series. id be happy to assess in person to see if i can do $' + p.max + ' cash does that work for you?' };
  }

  // ---- phone numbers: paste anything (+61 412 345 678, 0412-345-678), get 0412 345 678 ----
  function auMobile(str) {
    var d = String(str || '').replace(/\D/g, '');
    if (/^61\d{9}$/.test(d)) d = '0' + d.slice(2);        // +61 412 345 678 -> 0412 345 678
    else if (/^610\d{9}$/.test(d)) d = d.slice(2);        // +61 0412... typed by mistake
    var mobile = /^04\d{8}$/.test(d), f;
    if (d.length >= 10 && d.charAt(1) === '4') f = d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7, 10) + d.slice(10);
    else if (d.length >= 10) f = d.slice(0, 2) + ' ' + d.slice(2, 6) + ' ' + d.slice(6, 10) + d.slice(10);
    else if (d.length > 7) f = d.slice(0, 4) + ' ' + d.slice(4, 7) + ' ' + d.slice(7);
    else if (d.length > 4) f = d.slice(0, 4) + ' ' + d.slice(4);
    else f = d;
    return { digits: d, formatted: f, mobile: mobile };
  }

  // ---- time suggestions ----
  // day's free window (minutes from midnight), existing meetups that day (start minutes), now (minutes, only for today)
  // returns up to n start times in minutes. A meetup takes ~10 min and they can be booked back to back.
  function suggestSlots(opts) {
    var wins = opts.windows || (opts.window ? [[opts.window.start, opts.window.end]] : []), booked = (opts.booked || []).slice().sort(function (a, b) { return a - b; }), n = opts.n || 4, dur = opts.duration || 10, gap = opts.gap != null ? opts.gap : 0, lead = opts.lead || 45, out = [];
    wins.forEach(function (w) {
      var earliest = w[0];
      if (opts.now != null) earliest = Math.max(earliest, opts.now + lead);
      earliest = Math.ceil(earliest / 5) * 5;
      for (var t = earliest; t + dur <= w[1]; t += 5) {
        var clash = booked.some(function (b) { return t < b + dur + gap && b < t + dur + gap; });
        if (clash) continue;
        if (out.length && t - out[out.length - 1] < 30 && t > out[out.length - 1]) continue; // spread the options out
        out.push(t);
      }
    });
    return out.sort(function (a, b) { return a - b; }).slice(0, n);
  }
  function clock(min) { var h = Math.floor(min / 60), m = min % 60, ap = h >= 12 ? 'PM' : 'AM', h12 = h % 12 === 0 ? 12 : h % 12; return h12 + ':' + (m < 10 ? '0' : '') + m + ap; }

  // ---- message library (Ethan's real wording). need: names of fill-ins the text uses ----
  var LIB = [
    { group: 'Start', items: [
      { l: 'First message', t: 'Hey, which model is it and any issues?', note: 'The very first reply to a new chat.' },
      { l: 'They gave the model only', t: 'Sweet any issues?', note: 'They said the model but not the condition.' },
      { l: 'Ask their price', t: 'sweet how much are you looking for?', note: 'On a good phone, to hear their number first.' },
      { l: 'Vague fault', t: 'no worries, what do you mean by glitches?', note: 'When the fault is not clear.' },
      { l: 'Model not on the list', t: 'No worries happy to check with the technician for current pricing on that one, in the mean time did you have a price in mind?', note: 'Model or phone not on the price list.' } ] },
    { group: 'Quote', quote: true, items: [] },
    { group: 'Pushback', items: [
      { l: 'Ask what they had in mind', t: 'no worries what price did you have in mind?', note: 'First reply when they say it is too low.' },
      { l: 'Ask what they had in mind (2)', t: 'no worries did you have a different price in mind?', note: 'Same idea, other wording.' },
      { l: 'Offer a little more', t: 'Happy to do ${offer} if the battery health is above 80%?', need: ['offer'], note: 'Your new, higher offer. Never above “Most you can say”. If they want more than that, text Ethan.' },
      { l: 'Let it go', t: 'No worries get back to me for quick and easy cash', note: 'When they will not move.' } ] },
    { group: 'Time & place', items: [
      { l: 'Offer today at the spot', t: 'happy to meet you today at ${spot} if that works for you?', need: ['spot'], note: 'Offer today at the usual spot.' },
      { l: 'Offer a time', t: 'No worries happy to do ${time} does that work for you?', need: ['time'], note: 'Use the suggested times on the Book tab.' },
      { l: 'Tomorrow instead', t: 'Happy to do tomorrow instead. What time works for you?', note: 'They cannot do today.' },
      { l: 'Tomorrow is busy', t: 'No worries mostly busy tomorrow, does a time today work for you?', note: 'They ask for a day that is full.' },
      { l: 'They ask for another spot', t: 'Sorry, but all my customers always come to me as I have many meetups at my spot, so I need to be available for everyone, and it’s just the way we have always done it', note: 'Then offer another time.' } ] },
    { group: 'Questions', items: [
      { l: 'Do you have a shop?', t: 'No, we don’t have an upfront shop. ${spot} is purely a meeting point where we meet all our customers 🙂', need: ['spot'], note: 'They ask if there is a store or shopfront.' } ] },
    { group: 'Number', items: [
      { l: 'Ask for their number', t: 'what was your contact number for this booking?', note: 'After a time is agreed. Needed before every booking.' } ] },
    { group: 'Booked', items: [
      { l: 'Confirm the booking', t: 'easy as booked in see you then', note: 'Ethan’s confirmation.' },
      { l: 'Still good?', t: 'Just checking that still works for you?', note: 'If they go quiet before the meetup.' } ] },
    { group: 'Not a fit', items: [
      { l: 'Does not turn on', t: 'Unfortunately will need it to turn on.', note: 'It does not turn on.' },
      { l: 'iPhone 12 or older', t: 'No worries unfortunately mainly buying 13s and above, however due to the age of the model and current condition would be at about ${price} cash. Does that work for you', need: ['price'], note: 'Only if the table gives a price.' },
      { l: 'iPads and others', t: 'Mainly iphones at this moment in time.', note: 'Asked about iPads or other devices.' },
      { l: 'Asked to unlock', t: 'Sorry but unfortunately we do not unlock phones.', note: 'Asked to unlock or remove a lock.' } ] },
    { group: 'Follow up', items: [
      { l: 'One day later', t: 'Hey, just following up with you if you’re still looking to sell your iPhone?', note: 'One day after the quote, if they seem interested.' },
      { l: 'Friendly check-in', t: 'Hey ! did you end up selling your phone!', note: 'Another way to ask.' },
      { l: 'They kept it', t: 'No worries at all, do let me know the second you want to get some cash for it and can book you in. Cheers', note: 'They decided to keep it.' } ] },
    { group: 'After sale', items: [
      { l: 'Ask for a review', t: 'Sell My Phone Townsville would love your feedback ${review}', need: ['review'], note: 'Only after they have been paid.' } ] }
  ];
  // text-replacement shortcuts for the iPhone keyboard (and Mac): the messages that never need a fill-in
  var KEYS = [
    ['zzfirst', 'Hey, which model is it and any issues?'],     ['zzany', 'Sweet any issues?'], ['zzhow', 'sweet how much are you looking for?'], ['zzmind', 'no worries what price did you have in mind?'], ['zzdiff', 'no worries did you have a different price in mind?'],
    ['zztom', 'Happy to do tomorrow instead. What time works for you?'], ['zzon', 'Unfortunately will need it to turn on.'], ['zznum', 'what was your contact number for this booking?'],
    ['zzbook', 'easy as booked in see you then'], ['zzstill', 'Just checking that still works for you?'], ['zzfu', 'Hey, just following up with you if you\u2019re still looking to sell your iPhone?'],
    ['zzsold', 'Hey ! did you end up selling your phone!'], ['zzclose', 'No worries at all, do let me know the second you want to get some cash for it and can book you in. Cheers'],
    ['zzleave', 'No worries get back to me for quick and easy cash'], ['zzipad', 'Mainly iphones at this moment in time.'], ['zzunlock', 'Sorry but unfortunately we do not unlock phones.'],
    ['zztech', 'No worries happy to check with the technician for current pricing on that one, in the mean time did you have a price in mind?']
  ];
  function fill(text, vals) { return text.replace(/\$\{(\w+)\}/g, function (m, k) { return vals[k] ? vals[k] : m; }); }
  function missing(item, vals) { return (item.need || []).filter(function (k) { return !vals[k]; }); }

  var api = { price: price, joinFaults: joinFaults, faultWords: faultWords, auMobile: auMobile, quoteMessage: quoteMessage, TONES: TONES, faultNames: faultNames, KEYS: KEYS, counter: counter, suggestSlots: suggestSlots, clock: clock, LIB: LIB, fill: fill, missing: missing, STEP_CENTS: STEP_CENTS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.VACORE = api;
})(typeof window !== 'undefined' ? window : this);
