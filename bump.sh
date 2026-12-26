#!/bin/sh
# Sätter ett nytt versionsnummer på alla egna moduler så att webbläsaren inte blandar gamla och nya filer.
V=$(date +%Y%m%d%H%M)
sed -i -E "s#(from '\./(audio|bikes|board|body|desert|landmarks|mats|nosleep-media|plan|profile|route|scan|strava|sync|world)\.js)(\?v=[0-9]+)?'#\1?v=$V'#g" *.js
sed -i -E "s#src=\"app\.js(\?v=[0-9]+)?\"#src=\"app.js?v=$V\"#" index.html
echo "version $V"
