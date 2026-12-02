#!/usr/bin/env bash
L=/c/Users/DELL/datacare-lab; $L/pgsql/bin/pg_ctl.exe -D $L/pgdata -l $L/pg.log -o "-p 55470 -c listen_addresses=127.0.0.1 -c TimeZone=UTC" start
