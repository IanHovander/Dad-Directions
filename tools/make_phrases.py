#!/usr/bin/env python3
"""Every line Dad can say. Writes docs/voice/phrases.json: {id: text}."""
import json, os
P = {}
def add(k, *v):
    for i, t in enumerate(v): P[f'{k}.{i+1}'] = t
add('start', "Okay. From where you are, just start heading out.", "Alright. From here, just keep going.")
add('start.home', "From the house here, just keep going.")
for d in ('left', 'right'):
    add('start.' + d, f"Okay. Just go out to the {d}.", f"Alright. You'll head out to the {d}.")
    add('start.home.' + d, f"From the house here, just go out to the {d}.")
for k, d in dict(n='north', ne='northeast', e='east', se='southeast', s='south', sw='southwest', w='west', nw='northwest').items():
    add('start.face.' + k, f"Okay. You'll want to head {d}.", f"Alright. From where you are, you'll be facing {d}.")
    add('face.' + k, f"You'll be facing {d}.", f"You'll be heading {d}.")
add('dip.s', "You'll go down a slight little dip, and back up.", "There's a little dip there, and then you come back up.", "It'll dip down just a little, and come right back up.")
add('dip.b', "You'll go way down, and then right back up the other side.", "Then you go down a big hill, and back up the other side.")
add('bump.s', "You'll go over a slight little rise, and back down.", "It goes up just a little, and then back down.")
add('bump.b', "You'll go up and over a pretty good hill.", "Then you go up a big hill, and down the other side.")
add('up.slight', "Then you go up the slight incline, not very steep.", "Then it'll go up just slightly.", "And there's a slight little uphill there.")
add('up.med', "Then you'll go up a hill.", "And then it goes uphill for a while.", "And you'll find a hill there that goes up.")
add('up.steep', "And then you'll find a much steeper hill that'll go up.", "Then it gets pretty steep, going up.")
add('up.vsteep', "And then it goes up real steep. You'll feel it.", "Then there's a really steep hill going up.")
add('up.more', "It'll get a little bit steeper.", "And then it gets a lot steeper.")
add('up.less', "It'll ease off a little bit, but you're still going up.")
add('up.long', "It goes up real gradual, for a good long while.", "You'll be going uphill for a long time. Just keep going.")
add('down.slight', "It'll drop down just slightly.", "Then you'll head downhill a little bit.", "And it goes down a slight little hill.")
add('down.med', "Then you'll go down a hill.", "And then it goes downhill for a while.", "And then you go on down the hill.")
add('down.steep', "Then it drops down pretty steep.", "And then you'll go down a much steeper hill.")
add('down.vsteep', "And then it goes down real steep. Use your brakes.", "Then there's a really steep hill going down.")
add('down.more', "It'll get a little bit steeper going down.", "And then it drops a lot steeper.")
add('down.less', "It'll ease off a little bit, but you're still going down.")
add('down.long', "It goes down real gradual, for a good long while.", "You'll be going downhill for a long time. Just keep going.")
add('flat', "And it'll flatten out.", "And then it'll kind of flatten out.", "Then it flattens out again.")
add('flat.stay', "It's pretty flat through here.", "It stays pretty flat. Just keep going.")
add('flat.long', "Then it's flat for a good long while. Just keep going.", "And it's just flat, for miles. Keep going.")
add('roll', "It goes up and down a little bit. Nothing major.", "It kind of rolls up and down there for a while.")
add('lights.1', "You'll go through a light. Just keep going.")
add('lights.2', "You'll go through a couple of lights.")
add('lights.3', "You'll go through a bunch of lights.")
add('tunnel', "You'll go through a tunnel.")
add('bridge', "You'll go across the bridge there. It's flat.")
# curves, and what the road feels like in them
for d, o in (('left', 'right'), ('right', 'left')):
    add(f'curve.dip.{d}', f"The road'll curve to the {d} and it'll dip, and then straighten out.")
    add(f'curve.over.{d}', f"The road'll curve to the {d} over a little rise, and then straighten out.")
    add(f'curve.down.{d}', f"It'll curve to the {d} going down, and then straighten out.", f"The road'll drop down and curve to the {d}.")
    add(f'curve.up.{d}', f"It'll curve to the {d} going up, and then straighten out.", f"The road'll go up and curve to the {d}.")
    add(f'curve.steepup.{d}', f"The road'll curve up a steep hill to the {d}.")
    add(f'curve.steepdown.{d}', f"The road'll curve down a steep hill to the {d}.")
    add(f'curve.flat.{d}', f"The road'll curve to the {d}, and then straighten out.", f"It'll bend a little to the {d} there.")
    add(f'curve.loop.{d}', f"It'll loop all the way around to the {d}.")
    add(f'curve.ess.{d}', f"It'll curve to the {d}, and then back to the {o}.")
    add(f'tilt.{d}', f"You'll feel the road tilt to the {d}.")
add('curve.many', "It curves back and forth there for a while.")
add('tip.up', "As you turn, you'll feel it tip up.")
add('tip.down', "As you turn, you'll feel it drop away.")
CTX = {'plain': '', 'bottom': 'At the bottom of the hill, ', 'top': 'At the top of the hill, ', 'up': 'Partway up the hill, ', 'down': 'Partway down the hill, ', 'flat': 'Right after it flattens out, ', 'curve': 'Right after it straightens out, '}
EXIT = {'plain': ["Get to the right to exit."], 'bottom': ["Just as you get to the bottom of the hill, get to the right to exit."], 'top': ["Just as you come over the top, get to the right to exit."]}
add('exit.flat', "And then just as it starts to flatten out, get to the right to exit.")
add('exit.curve', "Right as it straightens out, get to the right to exit.")
CTL = {'none': '{}take a {}.', 'light': '{}you come to a light. Take a {}.', 'stop': '{}you come to a stop sign. Take a {}.'}
cap = lambda s: s[0].upper() + s[1:]
for c, ct in CTX.items():
    for k, kt in CTL.items():
        for d in ('left', 'right'): add(f'turn.{c}.{k}.{d}', cap(kt.format(ct, d)))
    if c not in ('flat', 'curve'): add(f'exit.{c}', cap(ct + 'take the exit.'), *EXIT.get(c, []))
for d in ('left', 'right'):
    add(f'turn.sharp.{d}', f"Take a real sharp {d}.")
    add(f'fork.{d}', f"The road splits there. Stay to the {d}.")
    add(f'ramp.{d}', f"Take a {d}, and get on the freeway.")
    add(f'arrive.{d}', f"And then on your {d}, you'll see it.", f"And right there on your {d}, that's it.")
add('fork.middle', "The road splits there. Stay in the middle.")
add('exit.left', "Take the exit on the left.")
# right at the end of a curve: "right as it curves, you come to a light"
for k, kt in CTL.items():
    for d in ('left', 'right'): add(f'turn.bend.{k}.{d}', cap(kt.format('Right as it curves, ', d)))
# how far: "go about half a mile", and partway there, "go about half a mile more"
FAR = {'ft500': 'five hundred feet', 'ft700': 'seven hundred feet', 'ft1000': 'a thousand feet', 'mi025': 'a quarter mile', 'mi033': 'a third of a mile', 'mi05': 'half a mile', 'mi075': 'three quarters of a mile', 'mi1': 'a mile', 'mi1h': 'one and a half miles'}
NUM = {2: 'two', 3: 'three', 4: 'four', 5: 'five', 6: 'six', 7: 'seven', 8: 'eight', 9: 'nine', 10: 'ten', 12: 'twelve', 15: 'fifteen', 20: 'twenty', 25: 'twenty five', 30: 'thirty', 40: 'forty', 50: 'fifty', 60: 'sixty'}
for k, t in {**FAR, **{f'mi{n}': f'{w} miles' for n, w in NUM.items()}}.items(): add('dist.' + k, *([] if k in ('mi1h', 'mi033') else [f"Go about {t}."]), *([f"You'll go about {t}."] if k in ('mi033', 'mi05', 'mi075', 'mi1', 'mi1h', 'mi2') else [])) # some only came out clean one way
for k, t in {'mi025': 'a quarter mile', 'mi05': 'half a mile', 'mi1': 'a mile'}.items(): add('more.' + k, *([] if k == 'mi025' else [f"Go about {t} more."]), *([f"It's about {t} more."] if k == 'mi025' else []))
for n in (2, 5, 10): add(f'more.mi{n}', f"Go about {NUM[n]} more miles.")
# when only the end of a stretch is flat: "You'll go down the hill, and about two miles later, when it's pretty flat, it'll be on your right."
add('gist.down', "You'll go down the hill."); add('gist.up', "You'll go up the hill.")
LATER = {'mi033': 'a third of a mile', 'mi05': 'half a mile', 'mi075': 'three quarters of a mile', 'mi1': 'a mile', 'mi1h': 'a mile and a half', **{f'mi{n}': f'{NUM[n]} miles' for n in (2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 15, 20, 25, 30, 40, 50, 60)}}
for k, t in LATER.items(): add('later.' + k, f"And about {t} later, when it's pretty flat,")
for d in ('left', 'right'): add('close.' + d, f"you'll take a {d}."); add('there.' + d, f"it'll be on your {d}.")
add('close.exit', "you'll take the exit."); add('there', "it'll be right there.")
add('ramp.straight', "Then you'll get on the freeway.")
add('uturn', "Turn yourself around, and go back the other way.")
add('ferry', "Then you get on the ferry. This part's real flat.")
add('offferry', "Get off the ferry, and just keep going.")
add('arrive', "And then you'll see it. You're there.")
# after "that's it": how much higher or lower than the start, or how high above sea level when that's about the same
TENS = ' ten twenty thirty forty fifty sixty'.split(' '); ONES = ' one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen'.split(' ')
def feet(n): # "one hundred and fifty", "twelve hundred", "twenty five hundred". Not "a hundred": "about a hundred" sounds like "about eight hundred"
    if n < 100: return TENS[n // 10]
    if n % 1000 == 0: return ONES[n // 1000] + ' thousand'
    h = n // 100; h = ONES[h] if h < 19 else f'{TENS[h // 10]} {ONES[h % 10]}'; return h + ' hundred' + (' and fifty' if n % 100 else '')
UP = [50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 600, 700, 800, 900, 1000, 1200, 1500, 1800, *range(2000, 6501, 500)]
for n in UP: add(f'end.up{n}', f"Now you're about {feet(n)} feet higher than where you started."); add(f'end.down{n}', f"Now you're about {feet(n)} feet lower than where you started."); add(f'end.sea{n}', f"Now you're about {feet(n)} feet above sea level.")
add('end.sea0', "Now you're right down at sea level.")
add('far.up', "If you start going up, you went too far.", "If it starts going uphill again, you missed it.")
add('far.down', "If you start going down, you went too far.", "If it starts going downhill, you missed it.")
add('miss', "You missed it. That's alright. Just keep going.", "You missed it. Hang on a second.")
add('miss.up', "You went too far. You shouldn't be going up.")
add('miss.down', "You went too far. You shouldn't be going down.")
add('game.new', "Okay. Let's see if you can get this one.", "Alright. Where am I going?")
add('game.great', "Yep, that's it. You got it.")
add('game.close', "Oh, you're pretty close.")
add('game.ok', "Not quite, but you're in the right direction.")
add('game.bad', "No, that's not even close.")
add('hello', "Where do you want to go?")
out = os.path.join(os.path.dirname(__file__), '..', 'docs', 'voice', 'phrases.json')
json.dump(P, open(out, 'w'), indent=0); print(len(P), 'phrases')
