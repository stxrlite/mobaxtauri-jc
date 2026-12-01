//! Parses the quick-connect field into a connection target.
//!
//! People paste what they would type in a shell, so besides `user@host` and
//! `user@host:port` this accepts an `ssh` command line with `-p` and `-l`,
//! an `ssh://` URL, and bracketed IPv6 hosts. Anything else is refused with a
//! message instead of being guessed at (for example `ssh root@host` must not
//! turn into the user name `ssh root`).

use serde::Serialize;

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QuickConnectTarget {
    pub user: String,
    pub host: String,
    /// `None` when the input did not name a port.
    pub port: Option<u16>,
}

pub fn parse_quick_connect(input: &str) -> Result<QuickConnectTarget, String> {
    let input = input.trim();
    if input.is_empty() {
        return Err("Enter a target such as user@host".into());
    }
    if let Some(url) = input.strip_prefix("ssh://") {
        return parse_destination(url, None, None);
    }

    let mut words = input.split_whitespace().peekable();
    if words.peek() != Some(&"ssh") {
        if input.split_whitespace().count() > 1 {
            return Err("Quick connect takes user@host or an ssh command".into());
        }
        return parse_destination(input, None, None);
    }
    words.next();

    let mut port = None;
    let mut user = None;
    let mut destination = None;
    while let Some(word) = words.next() {
        if let Some(value) = word.strip_prefix("-p") {
            let value = if value.is_empty() {
                words.next()
            } else {
                Some(value)
            };
            port = Some(parse_port(value.ok_or("-p needs a port number")?)?);
        } else if let Some(value) = word.strip_prefix("-l") {
            let value = if value.is_empty() {
                words.next()
            } else {
                Some(value)
            };
            user = Some(value.ok_or("-l needs a user name")?.to_string());
        } else if word.starts_with('-') {
            return Err(format!(
                "Quick connect supports only -p and -l; save a session to use {word}"
            ));
        } else if destination.replace(word).is_some() {
            return Err("Remote commands are not supported in quick connect".into());
        }
    }
    let destination = destination.ok_or("The ssh command has no destination")?;
    parse_destination(destination, user, port)
}

/// Parses `[user@]host[:port]`, with `-l`/`-p` values from the command line.
fn parse_destination(
    destination: &str,
    flag_user: Option<String>,
    flag_port: Option<u16>,
) -> Result<QuickConnectTarget, String> {
    let (user, rest) = match destination.rsplit_once('@') {
        Some((user, rest)) => (Some(user.to_string()), rest),
        None => (None, destination),
    };
    let user = user
        .or(flag_user)
        .ok_or("Add a user name, for example root@host")?;
    if user.is_empty() || user.chars().any(|c| c.is_whitespace() || c == '@') {
        return Err(format!("Invalid user name: {user}"));
    }

    let (host, port) = split_host_port(rest)?;
    if host.is_empty() || !host.chars().all(is_host_char) {
        return Err(format!("Invalid host: {rest}"));
    }
    Ok(QuickConnectTarget {
        user,
        host: host.to_string(),
        port: port.or(flag_port),
    })
}

fn split_host_port(rest: &str) -> Result<(&str, Option<u16>), String> {
    if let Some(bracketed) = rest.strip_prefix('[') {
        let (host, after) = bracketed
            .split_once(']')
            .ok_or("Missing ] after the IPv6 address")?;
        return match after.strip_prefix(':') {
            Some(port) => Ok((host, Some(parse_port(port)?))),
            None if after.is_empty() => Ok((host, None)),
            None => Err(format!("Invalid host: {rest}")),
        };
    }
    match rest.matches(':').count() {
        0 => Ok((rest, None)),
        // A single colon separates the port; more means a bare IPv6 address.
        1 => {
            let (host, port) = rest.split_once(':').unwrap_or((rest, ""));
            Ok((host, Some(parse_port(port)?)))
        }
        _ => Ok((rest, None)),
    }
}

fn parse_port(value: &str) -> Result<u16, String> {
    match value.parse::<u16>() {
        Ok(port) if port > 0 => Ok(port),
        _ => Err(format!("Invalid port: {value}")),
    }
}

fn is_host_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | ':' | '%')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn target(user: &str, host: &str, port: Option<u16>) -> QuickConnectTarget {
        QuickConnectTarget {
            user: user.into(),
            host: host.into(),
            port,
        }
    }

    #[test]
    fn parses_plain_destinations() {
        assert_eq!(
            parse_quick_connect("root@10.0.0.5"),
            Ok(target("root", "10.0.0.5", None))
        );
        assert_eq!(
            parse_quick_connect("  deploy@db.example.test:2222 "),
            Ok(target("deploy", "db.example.test", Some(2222)))
        );
    }

    #[test]
    fn strips_a_leading_ssh_command() {
        assert_eq!(
            parse_quick_connect("ssh root@107.172.136.92"),
            Ok(target("root", "107.172.136.92", None))
        );
    }

    #[test]
    fn reads_port_and_user_flags_in_any_position() {
        let expected = Ok(target("ops", "host.example.test", Some(2200)));
        assert_eq!(
            parse_quick_connect("ssh -p 2200 ops@host.example.test"),
            expected
        );
        assert_eq!(
            parse_quick_connect("ssh ops@host.example.test -p 2200"),
            expected
        );
        assert_eq!(
            parse_quick_connect("ssh -p2200 ops@host.example.test"),
            expected
        );
        assert_eq!(
            parse_quick_connect("ssh -l ops -p 2200 host.example.test"),
            expected
        );
    }

    #[test]
    fn accepts_ssh_urls_and_ipv6() {
        assert_eq!(
            parse_quick_connect("ssh://admin@example.test:2022"),
            Ok(target("admin", "example.test", Some(2022)))
        );
        assert_eq!(
            parse_quick_connect("root@[2001:db8::1]:22"),
            Ok(target("root", "2001:db8::1", Some(22)))
        );
        assert_eq!(
            parse_quick_connect("root@2001:db8::1"),
            Ok(target("root", "2001:db8::1", None))
        );
    }

    #[test]
    fn refuses_input_it_would_have_to_guess() {
        for input in [
            "",
            "host.example.test",
            "ssh",
            "ssh -p",
            "ssh -i ~/.ssh/id_ed25519 root@host",
            "ssh root@host uptime",
            "root@host:0",
            "root@host:99999",
            "root@host:ssh",
            "root@",
            "root@bad host",
            "ssh root@host extra words",
            "two words@host",
            "root@[::1",
        ] {
            assert!(parse_quick_connect(input).is_err(), "{input:?} should fail");
        }
    }
}
