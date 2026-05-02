---
layout: page
title: "Family Tree"
permalink: /family-tree/
nav_order: 1
---

The original site used a WordPress plugin to render an interactive family tree
that did not export with the content. Until that is rebuilt, browse the
individual family pages, each of which contains the lineage and notes for
that branch.

## Families

{% for post in site.posts %}
- [{{ post.title }}]({{ post.url | relative_url }})
{% endfor %}
