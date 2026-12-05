# Importing your X archive

Yearbook can merge your own official X archive with public timeline results.

1. Request and download your archive from X account settings.
2. Extract the downloaded ZIP on your own device.
3. Find the `data/tweets.js` file inside the extracted archive.
4. In Yearbook, choose that `tweets.js` file in the optional archive import field.
5. Generate your recap.

The import accepts the standard JavaScript-wrapped X archive format and JSON tweet arrays. It is parsed locally in your browser. The file is not sent to Yearbook's server, saved, or uploaded anywhere by the app.

Archive exports may contain additional account data. Only select the `tweets.js` file, not the full ZIP or unrelated archive files. Yearbook currently imports post text, timestamps, and available like/repost/reply counts. Some fields may be absent in older exports.

An archive represents the data included in the export you downloaded. Deleted content, content excluded by X, and data not present in the export cannot be recovered. Engagement figures in an archive may differ from current public counts.
