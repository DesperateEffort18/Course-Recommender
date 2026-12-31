# Requirement files

One block per major or minor, written from its page in the UMass catalog. `python pipeline/requirements.py`
checks every course code here against that page and fails if one is not on it.

```
== Computer Science | Major | Page26088     name, kind, catalog page
? BS | BA                                   options: a student picks one
# Core courses @BS                          section, optionally only for some options (numbers or names)
CICS 110, MATH 131                          each is required
one MATH 233 | STATISTC 315 : label         one of these
3 of COMPSCI 220, COMPSCI 230 : label       three of these
3 any COMPSCI 300+ : label                  electives by subject and level (300+, 100-199)
each "Required Courses"                     every line under that text on the page
2 of "Core C"                               two of the courses under that text
within "The Bachelor of Arts"               start later lookups after this text
note Study abroad or language: ...          a requirement with no fixed course list
use Isenberg core                           include a shared block
```
