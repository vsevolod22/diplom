package main

import rego.v1

deny_root contains "root" if {
    input.root
}

deny_private_key contains "private_key" if {
    input.private_key
}

warn_healthcheck contains "no_healthcheck" if {
    not input.healthcheck
}
