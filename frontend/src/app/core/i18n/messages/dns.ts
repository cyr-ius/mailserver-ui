import { defineMessages } from '../catalog';

export const dns = defineMessages({
  en: {
    'dns.intro':
      'The records to publish for each hosted domain. DKIM entries come from the keys the mailserver generated; MX, SPF and DMARC are suggestions built from its hostname — review them before publishing.',
    'dns.whyAllThree': 'Why all three',
    'dns.whyIntro': 'DKIM alone is not enough: receiving servers also check',
    'dns.whySpf': '(which hosts may send for the domain) and',
    'dns.whyDmarc':
      '(what to do when a check fails, and where to send reports). Publish all three to avoid being flagged as spam.',
    'dns.spf1': 'A single TXT record on the domain apex.',
    'dns.spf2': 'authorises the hosts listed as MX for the domain; add',
    'dns.spf3': 'for any other sender (an SMTP relay, a newsletter provider…). Finish with',
    'dns.spf4': '(reject anything else) or',
    'dns.spf5':
      '(soft fail) while you are still testing. Only one SPF record per domain, and no more than 10 DNS lookups.',
    'dns.dmarc1': 'A TXT record on',
    'dns.dmarc2': 'Start with',
    'dns.dmarc3': 'to collect reports without affecting delivery, then move to',
    'dns.dmarc4': 'finally',
    'dns.dmarc5': 'once the aggregate reports sent to',
    'dns.dmarc6': 'show that all your legitimate mail passes.',
    'dns.dmarc7': 'require strict alignment between the',
    'dns.dmarc8': 'domain and the DKIM/SPF domain; use',
    'dns.dmarc9': '(relaxed) if you send from subdomains.',
    'dns.loading': 'Loading DNS records…',
    'dns.noDomain': 'No hosted domain yet. Create a mailbox to get its records.',
    'dns.loadError': 'Unable to load the DNS records.',
  },
  fr: {
    'dns.intro':
      "Les enregistrements à publier pour chaque domaine hébergé. Les entrées DKIM proviennent des clés générées par le serveur de messagerie ; MX, SPF et DMARC sont des suggestions construites à partir de son nom d'hôte — vérifiez-les avant de les publier.",
    'dns.whyAllThree': 'Pourquoi les trois',
    'dns.whyIntro': 'DKIM seul ne suffit pas : les serveurs destinataires vérifient aussi',
    'dns.whySpf': '(quels hôtes peuvent envoyer pour le domaine) et',
    'dns.whyDmarc':
      "(que faire en cas d'échec d'une vérification, et où envoyer les rapports). Publiez les trois pour éviter d'être classé comme spam.",
    'dns.spf1': 'Un seul enregistrement TXT à la racine du domaine.',
    'dns.spf2': 'autorise les hôtes listés comme MX du domaine ; ajoutez',
    'dns.spf3':
      'pour tout autre expéditeur (un relais SMTP, un fournisseur de newsletters…). Terminez par',
    'dns.spf4': '(rejeter tout le reste) ou',
    'dns.spf5':
      '(échec souple) tant que vous êtes en phase de test. Un seul enregistrement SPF par domaine, et pas plus de 10 requêtes DNS.',
    'dns.dmarc1': 'Un enregistrement TXT sur',
    'dns.dmarc2': 'Commencez par',
    'dns.dmarc3': 'pour recueillir des rapports sans affecter la remise, puis passez à',
    'dns.dmarc4': 'enfin à',
    'dns.dmarc5': 'lorsque les rapports agrégés envoyés à',
    'dns.dmarc6': 'montrent que tout votre courrier légitime passe.',
    'dns.dmarc7': 'exigent un alignement strict entre le domaine',
    'dns.dmarc8': 'et le domaine DKIM/SPF ; utilisez',
    'dns.dmarc9': '(souple) si vous envoyez depuis des sous-domaines.',
    'dns.loading': 'Chargement des enregistrements DNS…',
    'dns.noDomain':
      "Aucun domaine hébergé pour l'instant. Créez une boîte aux lettres pour obtenir ses enregistrements.",
    'dns.loadError': 'Impossible de charger les enregistrements DNS.',
  },
});
